"""Read-only, on-demand inspection of an imported movie or episode."""

import os
from pathlib import Path

from flask import jsonify
from flask_restx import Resource

from app.config import settings
from app.database import (TableEpisodes, TableEpisodesSubtitles, TableMovies, TableMoviesSubtitles,
                          TableShows, database, select)
from desktop.library import probe
from languages.get_languages import language_from_alpha2
from utilities.path_mappings import path_mappings
from utilities.video_analyzer import ignored_subtitle_codec

from ..utils import authenticate, visible_embedded_languages
from .subtitles import api_ns_subtitles


def _response(path=None, tracks=(), issue=None):
    response = jsonify(path=str(path) if path else None, tracks=tracks, issue=issue)
    response.headers['Cache-Control'] = 'no-store'
    return response


def _track_info(track, indexed, visible):
    general = settings.general
    filtered = ignored_subtitle_codec(track.codec)
    code = track.language if track.language != 'und' else None
    origin = track.language_source if code else 'unknown'
    if not code and general.default_und_embedded_subtitles_lang:
        code = general.default_und_embedded_subtitles_lang
        origin = 'default'

    # MediaInfo track IDs use container numbering. Only FFprobe uses the
    # zero-based stream indexes shown here by PyAV.
    if track.commentary:
        status = 'commentary'
    elif filtered:
        status = 'filtered'
    elif not general.use_embedded_subs:
        status = 'disabled'
    elif general.embedded_subtitles_parser != 'ffprobe':
        status = 'unverified' if code else 'unknown'
    elif track.index in indexed:
        saved = indexed[track.index]
        if (saved.language, saved.forced, saved.hi) != (code, track.forced, track.sdh):
            status = 'different'
        elif visible is not None and saved.language not in visible:
            status = 'hidden'
        else:
            status = 'indexed'
    else:
        status = 'pending' if code else 'unknown'

    return dict(index=track.index, language=(language_from_alpha2(code) if code else None) or 'Unknown',
                codec=track.codec, partial=track.partial, forced=track.forced, sdh=track.sdh, bitmap=track.bitmap,
                ignored=bool(filtered), filter=filtered, source=origin, status=status)


@api_ns_subtitles.hide
@api_ns_subtitles.route('subtitles/inspect/<string:media_type>/<int:media_id>')
class InspectTracks(Resource):
    @authenticate
    def get(self, media_type, media_id):
        """Use only the mapped library entry. Never accept a client-supplied media path."""
        if media_type == 'movie':
            item = select(TableMovies.path, TableMovies.profileId).where(TableMovies.radarrId == media_id)
            table, key = TableMoviesSubtitles, TableMoviesSubtitles.radarrId
            replace = path_mappings.path_replace_movie
        elif media_type == 'episode':
            item = (select(TableEpisodes.path, TableShows.profileId)
                    .join(TableShows, TableShows.sonarrSeriesId == TableEpisodes.sonarrSeriesId)
                    .where(TableEpisodes.sonarrEpisodeId == media_id))
            table, key = TableEpisodesSubtitles, TableEpisodesSubtitles.sonarrEpisodeId
            replace = path_mappings.path_replace
        else:
            return 'Unknown media type', 400
        row = database.execute(item).first()
        if not row or not row.path:
            return 'No media file for this library entry.', 404
        mapped = replace(row.path)
        if not mapped or not os.path.isabs(mapped) or mapped.lower().endswith('.strm'):
            return _response(mapped, issue='local')
        path = Path(mapped)
        try:
            if not path.is_file():
                return _response(path, issue='unavailable')
            # Opening the local file ourselves prevents the demuxer from following
            # secondary file or network references. No packets are decoded.
            with path.open('rb') as handle:
                streams = probe(handle)
        except ImportError:
            return _response(path, issue='probe')
        except (FileNotFoundError, PermissionError):
            return _response(path, issue='unavailable')
        except (OSError, ValueError, RuntimeError):
            return _response(path, issue='unreadable')
        indexed = {record.embedded_track_id: record for record in database.execute(
            select(table.embedded_track_id, table.language, table.forced, table.hi)
            .where(key == media_id, table.path.is_(None), table.embedded_track_id.is_not(None))
        )}
        visible = visible_embedded_languages(row.profileId)
        tracks = [_track_info(track, indexed, visible) for track in streams]
        return _response(path, tracks, issue=None if settings.general.use_embedded_subs else 'disabled')
