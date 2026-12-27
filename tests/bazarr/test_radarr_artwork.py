import pytest

from radarr.sync.parser import _movie_artwork


def test_selects_movie_poster_and_fanart_by_type():
    images = [
        {'coverType': 'fanart', 'url': '/MediaCover/1/fanart.jpg'},
        {'coverType': 'banner', 'url': '/MediaCover/1/banner.jpg'},
        {'coverType': 'poster', 'url': '/MediaCover/1/poster.jpg?v=1.2'},
    ]
    assert _movie_artwork(images) == ('/MediaCover/1/poster-500.jpg?v=1.2', '/MediaCover/1/fanart.jpg')


def test_legacy_untyped_covers_keep_their_order():
    assert _movie_artwork([{'url': '/poster.png'}, {'url': '/fanart.jpg'}]) == ('/poster-500.png', '/fanart.jpg')


def test_fanart_only_does_not_invent_a_poster_url():
    assert _movie_artwork([{'coverType': 'fanart', 'url': '/fanart.jpg'}]) == ('', '/fanart.jpg')


@pytest.mark.parametrize('images', [None, [], [None, {}, {'coverType': 'poster', 'url': None}]])
def test_unavailable_artwork(images):
    assert _movie_artwork(images) == ('', '')
