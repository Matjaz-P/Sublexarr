"""Guided setup uses the existing settings route and never replaces an assigned profile."""
import importlib
import json

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import create_engine, select

import api.system.setup as setup
from app.database import TableLanguagesProfiles as Profile, TableSettingsLanguages as Language, TableMovies as Movie


@pytest.fixture
def wizard(memory_session, monkeypatch, api_client, api_key):
    changes = []
    memory_session.add_all([
        Language(code2='en', code3='eng', name='English', enabled=0),
        Language(code2='sl', code3='slv', name='Slovenian', enabled=1),
        Profile(profileId=5, name='Personal', items='[]'),
        Movie(radarrId=1, title='One', tmdbId='1', path='/one.mkv', profileId=5),
        Movie(radarrId=2, title='Two', tmdbId='2', path='/two.mkv')
    ])
    memory_session.flush()
    monkeypatch.setattr(setup, 'database', memory_session)
    monkeypatch.setattr(setup, 'save_settings', lambda args: changes.append(dict(args)))
    monkeypatch.setattr(setup, 'event_stream', lambda *args: None)
    monkeypatch.setitem(setup._SOURCES, 'radarr', ('movie', Movie, lambda: None))

    def submit(**overrides):
        form = {
            'setup-managers': 'radarr', 'setup-preset': 'sdh', 'setup-languages': 'en',
            'settings-radarr-ip': 'radarr', 'settings-radarr-port': '7878',
            'settings-radarr-ssl': 'false', 'settings-radarr-base_url': '/', 'settings-radarr-apikey': 'test-only',
            **overrides
        }
        return api_client.post('/api/system/settings', data=form, headers={'X-API-KEY': api_key})
    return memory_session, changes, submit


def test_guided_setup_preserves_existing_choices_and_is_repeatable(wizard):
    session, changes, submit = wizard
    assert submit().status_code == 204
    assert session.get(Movie, 2).profileId is None
    assert session.get(Language, 'eng').enabled == session.get(Language, 'slv').enabled == 1
    assert 'settings-general-use_sonarr' not in changes[0]
    assert 'settings-general-use_embedded_subs' not in changes[0]
    new_id = changes[0]['settings-general-movie_default_profile']
    assert new_id != 5
    assert json.loads(session.get(Profile, new_id).items)[0]['hi'] == 'True'
    assert submit(**{'setup-assign': 'true', 'setup-embedded': 'true'}).status_code == 204
    assert changes[-1]['settings-general-movie_default_profile'] == new_id
    assert changes[-1]['settings-general-use_embedded_subs'] is True
    assert session.get(Movie, 1).profileId == 5
    assert session.get(Movie, 2).profileId == new_id
    assert submit(**{'setup-translate': 'true'}).status_code == 204
    translation_id = changes[-1]['settings-general-movie_default_profile']
    assert translation_id != new_id
    assert session.get(Profile, translation_id).preferTranslation
    assert not session.get(Profile, translation_id).autoTranslateFirst
    assert not session.get(Profile, new_id).preferTranslation
    assert session.get(Movie, 2).profileId == new_id


@pytest.mark.parametrize('bad', [
    {'setup-languages': 'unknown'}, {'setup-managers': 'other'}, {'setup-preset': 'invalid'},
    {'settings-radarr-ip': 'http://radarr'}, {'settings-radarr-base_url': '/http://radarr'},
    {'settings-radarr-port': '0'}, {'settings-radarr-apikey': ''},
])
def test_bad_input_leaves_settings_untouched(wizard, bad):
    session, changes, submit = wizard
    assert submit(**bad).status_code == 400
    assert not changes
    assert session.execute(select(Profile.profileId)).scalars().all() == [5]
    assert not session.get(Language, 'eng').enabled


def test_translation_preference_migration_defaults_to_search_and_keeps_profiles():
    migration = importlib.import_module('migrations.versions.58d0a6b93c4e_')
    with create_engine('sqlite://').begin() as connection, Operations.context(MigrationContext.configure(connection)):
        connection.exec_driver_sql('CREATE TABLE table_languages_profiles (name TEXT NOT NULL, items TEXT NOT NULL)')
        connection.exec_driver_sql("INSERT INTO table_languages_profiles VALUES ('English', '[]')")
        migration.upgrade()
        migration.upgrade()
        assert tuple(connection.exec_driver_sql('SELECT * FROM table_languages_profiles').one()) == ('English', '[]', 0, 0)


def test_setup_preserves_language_priority_and_removes_duplicates(wizard):
    session, changes, submit = wizard
    assert submit(**{'setup-languages': ['sl', 'en', 'sl']}).status_code == 204
    profile = session.get(Profile, changes[0]['settings-general-movie_default_profile'])
    assert [item['language'] for item in json.loads(profile.items)] == ['sl', 'en']
