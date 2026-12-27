from flask import Response, request
from flask_restx import Namespace, Resource

from desktop.organizer import LANGUAGES, MAX_BYTES, SUBTITLES
from utilities import folder_actions
from utilities.collection import collection, collection_options
from utilities.folder_libraries import libraries, LibraryError
from ..utils import authenticate

api_ns_collection = Namespace('Collection', description='Local libraries without a media manager')
NO_STORE = {'Cache-Control': 'no-store'}
JOB_MODULE = 'utilities.folder_actions'


def _selected():
    key = request.args.get('library')
    return libraries.scanner(key) if key else collection


def _body():
    body = request.get_json(silent=True)
    return body if isinstance(body, dict) else {}


@api_ns_collection.route('files/collection')
class FolderCollection(Resource):
    @authenticate
    def get(self):
        """Get the current scan or last completed inventory."""
        try:
            return _selected().snapshot(), 200, NO_STORE
        except (ValueError, OSError):
            return {'message': 'Cannot load this library. Refresh the list.'}, 404

    @authenticate
    def post(self):
        """Start a read-only scan relative to the configured media root."""
        key = request.args.get('library')
        try:
            if key:
                started = libraries.start(key)
            else:
                body = _body()
                if (not isinstance(body.get('folder'), str) or not isinstance(body.get('recursive'), bool)
                        or not isinstance(body.get('embedded'), bool)):
                    return {'message': 'Choose a folder and scan options.'}, 400
                started = collection.start(body['folder'], body['recursive'], body['embedded'])
        except (ValueError, RuntimeError, OSError):
            return {'message': 'Check the media mount, folder permissions and profile. Embedded checks require PyAV.'}, 400
        if not started:
            return {'message': 'A folder scan is already running.'}, 409
        return {'status': 'scanning'}, 202

    @authenticate
    def delete(self):
        """Stop the specified scan without changing media files."""
        try:
            _selected().stop(request.args.get('id'))
        except (ValueError, OSError):
            return {'message': 'Unknown library.'}, 404
        return '', 204


@api_ns_collection.route('files/collection/options')
class FolderOptions(Resource):
    @authenticate
    def get(self):
        """Get media root, folder choices, saved libraries and supported languages."""
        try:
            return dict(collection_options(), libraries=libraries.list()), 200, NO_STORE
        except (ValueError, OSError):
            return {'message': 'Cannot read saved library settings.'}, 500


@api_ns_collection.route('files/collection/libraries')
class FolderLibraries(Resource):
    @authenticate
    def post(self):
        """Save scan settings. Never downloads subtitles or edits media."""
        try:
            return {'id': libraries.save(_body())}, 200
        except LibraryError as exc:
            return {'message': str(exc)}, 400
        except (ValueError, OSError, RuntimeError):
            return {'message': 'Check the library name, folder, schedule and language profile.'}, 400

    @authenticate
    def delete(self):
        """Forget a library and its inventory. Leave all media in place."""
        try:
            libraries.remove(request.args.get('id'))
            return '', 204
        except (ValueError, OSError):
            return {'message': 'Could not remove the library. Reload and try again.'}, 400


def _enqueue(item, scan_id, index, language, action, body):
    from app.config import settings
    from app.jobs_queue import jobs_queue
    number = body.get('track')
    track = folder_actions.source_track(item, number)
    target = body.get('target') if action == 'translate' else language
    folder_actions.validate_languages(track, action, language, target)
    service = None
    if action == 'translate':
        service = body.get('service')
        if not service or service != settings.translator.translator_type:
            return {'message': 'Check the selected translation provider in AI Integration.'}, 400
    if action == 'sync' and settings.subsync.debug:
        return {'message': 'Turn off synchronization debug mode before synchronizing a folder subtitle.'}, 400
    job_id = jobs_queue.feed_jobs_pending_queue(
        job_name=f'Folder subtitles · {action}', module=JOB_MODULE, func='process',
        kwargs=dict(scan_id=scan_id, index=index, action=action, number=number, language=language,
                    target=target, service=service), is_progress=True, is_cancellable=True)
    if not job_id:
        return {'message': 'This task is already running.'}, 409
    return {'job': job_id}, 202


@api_ns_collection.route('files/collection/actions')
class FolderActions(Resource):
    @authenticate
    def post(self):
        """Prepare a preview for a verified scan item. No caller-supplied media paths or provider URLs."""
        from subtitles.folder_sources import search, download, FolderSourceError
        if request.content_length and request.content_length > 2 * MAX_BYTES + 4096:
            return {'message': 'Use a subtitle of at most 10 MiB.'}, 413
        body = _body()
        scan_id, index, language, action = (body.get(key) for key in ('scanId', 'index', 'language', 'action'))
        if (not isinstance(scan_id, str) or not scan_id or type(index) is not int or index < 0
                or not isinstance(language, str) or language not in LANGUAGES):
            return {'message': 'Select a video and a subtitle language.'}, 400
        try:
            item = folder_actions.scanner(scan_id).file(scan_id, index)
            if action == 'search':
                kind = body.get('kind')
                if kind not in ('movie', 'episode'):
                    return {'message': 'Choose a movie or episode.'}, 400
                return {'results': search(item.video, language, kind)}, 200, NO_STORE
            if action in ('translate', 'sync', 'convert'):
                return _enqueue(item, scan_id, index, language, action, body)
            if action == 'download' and isinstance(body.get('token'), str):
                data, hi, forced = download(item.video, language, body['token'])
            elif action == 'upload':
                fmt, text = body.get('format'), body.get('text')
                hi, forced = body.get('hi', False), body.get('forced', False)
                if (not isinstance(fmt, str) or '.' + fmt not in SUBTITLES or not isinstance(text, str)
                        or not isinstance(hi, bool) or not isinstance(forced, bool)):
                    return {'message': 'Select a valid SRT, VTT, SSA or ASS file.'}, 400
                data = folder_actions.parse(text.encode('utf-8'), fmt).to_string('srt').encode('utf-8')
            else:
                return {'message': 'Choose a subtitle action.'}, 400
            return {'preview': folder_actions.preview(scan_id, index, language, data, hi, forced)}, 200, NO_STORE
        except FolderSourceError as exc:
            return {'message': str(exc)}, 400
        except (ValueError, OSError, RuntimeError, OverflowError, IndexError, KeyError):
            return {'message': 'Check the subtitle format, language and track, or rescan if the file changed.'}, 400


@api_ns_collection.route('files/collection/jobs/<int:job_id>')
class FolderJob(Resource):
    @authenticate
    def get(self, job_id):
        """Return progress or an expiring preview, with no job arguments or service credentials."""
        from app.jobs_queue import jobs_queue
        jobs = jobs_queue.list_jobs_from_queue(job_id=job_id) if job_id else []
        if not jobs or jobs[0]['module'] != JOB_MODULE or jobs[0]['func'] != 'process':
            return {'message': 'Folder task unavailable.'}, 404
        job = jobs[0]
        result = dict(status=job['status'], progress=job['progress_value'], total=job['progress_max'])
        if job['status'] == 'completed':
            try:
                result['preview'] = folder_actions.describe(job['job_returned_value'])
            except (OSError, ValueError, RuntimeError):
                return {'message': 'The preview expired or the scan changed. Prepare another subtitle.'}, 410
        return result, 200, NO_STORE


@api_ns_collection.route('files/collection/export')
class FolderExport(Resource):
    @authenticate
    def post(self):
        """Return a temporary SRT for browser download, including on read-only mounts."""
        try:
            entry = folder_actions.get_preview(_body().get('token'))
        except ValueError:
            return {'message': 'Preview expired. Prepare another subtitle.'}, 410
        return Response(entry.payload, mimetype='application/x-subrip', headers={
            **NO_STORE, 'Content-Disposition': 'attachment; filename="subtitle.srt"', 'X-Content-Type-Options': 'nosniff'})


@api_ns_collection.route('files/collection/output')
class FolderOutput(Resource):
    @authenticate
    def post(self):
        """Publish the confirmed preview once, without replacing an existing file."""
        try:
            return {'filename': folder_actions.save_preview(_body().get('token'))}, 201
        except FileExistsError:
            return {'message': 'This subtitle already exists. Export a copy instead.'}, 409
        except (ValueError, RuntimeError):
            return {'message': 'File or scan changed, or preview expired. Prepare another subtitle.'}, 409
        except OSError:
            return {'message': 'Could not create the file. Check mount permissions or export a copy.'}, 400
