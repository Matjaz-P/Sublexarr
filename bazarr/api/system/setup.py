"""Guided setup only adds language choices and profiles. Existing profiles are never replaced."""

import json
import re
from threading import Lock

from dynaconf.validator import ValidationError

from app.config import save_settings
from app.database import (PROFILE_TYPE_BASIC, TableLanguagesProfiles, TableSettingsLanguages, TableMovies, TableShows,
                          database, insert, select, update, update_profile_id_list)
from app.event_handler import event_stream
from subtitles.indexer.movies import list_missing_subtitles_movies
from subtitles.indexer.series import list_missing_subtitles

_PRESETS = {'standard': 'Full dialogue', 'sdh': 'Hearing impaired', 'forced': 'Forced only'}
_SOURCES = {'radarr': ('movie', TableMovies, list_missing_subtitles_movies),
            'sonarr': ('serie', TableShows, list_missing_subtitles)}
_setup_lock = Lock()


def _connection(form, manager):
    prefix = f'settings-{manager}-'
    ip, port, ssl, path, key = (form.get(prefix + field, '') for field in ('ip', 'port', 'ssl', 'base_url', 'apikey'))
    if (not re.fullmatch(r'[\w.-]+|\[[a-fA-F0-9:.]+\]', ip) or not re.fullmatch('[0-9]{1,5}', port)
            or not 1 <= int(port) <= 65535 or ssl not in ('true', 'false')
            or not path.startswith('/') or re.search(r'[\s?#@:\\%]', path)
            or any(part in ('.', '..') for part in path.split('/')) or not re.fullmatch('[!-~]{1,256}', key)):
        return None
    return {f'settings-general-use_{manager}': True, prefix + 'ip': ip, prefix + 'port': int(port),
            prefix + 'ssl': ssl == 'true', prefix + 'base_url': path, prefix + 'apikey': key}


def _get_or_add_profile(codes, preset, prefer_translation):
    items = [dict(id=i, language=code, forced=str(preset == 'forced'), hi=str(preset == 'sdh'),
                  audio_exclude='False', audio_only_include='False') for i, code in enumerate(codes, 1)]
    label = _PRESETS[preset] + ' · ' + ', '.join(code.upper() for code in codes)
    names = set()
    next_id = 1
    for profile in database.execute(select(TableLanguagesProfiles)).scalars():
        names.add(profile.name)
        next_id = max(next_id, profile.profileId + 1)
        if (re.fullmatch(re.escape(label) + r'(?: \(\d+\))?', profile.name) and profile.profileType == PROFILE_TYPE_BASIC
                and profile.preferTranslation == prefer_translation and not profile.autoTranslateFirst
                and profile.cutoff is None and not profile.tag and not profile.originalFormat
                and profile.mustContain in (None, '', '[]') and profile.mustNotContain in (None, '', '[]')
                and json.loads(profile.items) == items):
            return profile.profileId, False
    name = label
    suffix = 1
    while name in names:
        suffix += 1
        name = f'{label} ({suffix})'
    # Existing editors supply explicit IDs, so a PostgreSQL sequence can lag behind the last profile.
    database.execute(insert(TableLanguagesProfiles).values(
        profileId=next_id, name=name, profileType=PROFILE_TYPE_BASIC, items=json.dumps(items),
        originalFormat=0, preferTranslation=prefer_translation, mustContain='[]', mustNotContain='[]'))
    return next_id, True


def save_setup(form):
    """Apply one reviewed setup without sending the entire profile table through the browser."""
    preset = form.get('setup-preset')
    codes = list(dict.fromkeys(form.getlist('setup-languages')))
    managers = set(form.getlist('setup-managers'))
    if preset not in _PRESETS or not managers or not managers.issubset(_SOURCES):
        return 'Choose a subtitle preset and at least one library.', 400
    if not codes or set(codes) != set(database.execute(select(TableSettingsLanguages.code2).where(
            TableSettingsLanguages.code2.in_(codes))).scalars()):
        return 'Choose supported subtitle languages.', 400

    changes = {}
    for manager in managers:
        connection = _connection(form, manager)
        if not connection:
            return 'Check the connection details and API key.', 400
        changes.update(connection)
    if form.get('setup-embedded') == 'true':
        changes['settings-general-use_embedded_subs'] = True
    with _setup_lock:
        profile_id, created = _get_or_add_profile(codes, preset, form.get('setup-translate') == 'true')
        for manager in managers:
            kind = _SOURCES[manager][0]
            changes[f'settings-general-{kind}_default_enabled'] = True
            changes[f'settings-general-{kind}_default_profile'] = profile_id
        update_profile_id_list.invalidate()
        try:
            save_settings(changes.items())
        except ValidationError:
            if created:
                database.execute(TableLanguagesProfiles.__table__.delete().where(
                    TableLanguagesProfiles.profileId == profile_id))
                update_profile_id_list.invalidate()
            return 'Could not save your settings. Check the connection details.', 406
        database.execute(update(TableSettingsLanguages).where(TableSettingsLanguages.code2.in_(codes)).values(enabled=1))
        if form.get('setup-assign') == 'true':
            for manager in managers:
                _, table, refresh = _SOURCES[manager]
                changed = database.execute(update(table).where(table.profileId.is_(None)).values(profileId=profile_id))
                if changed.rowcount:
                    refresh()
    event_stream('languages')
    event_stream('settings')
    return '', 204
