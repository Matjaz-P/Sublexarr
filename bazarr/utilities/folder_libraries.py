"""Saved scan definitions. A schedule only reads local metadata, never starts a download."""
import json
import logging
import os
from pathlib import Path
from tempfile import NamedTemporaryFile
from threading import RLock
import time
from uuid import uuid4

from utilities.collection import Collection, collection_folder

MAX_LIBRARIES = 12
INTERVALS = (0, 6, 12, 24, 168)


class LibraryError(ValueError):
    """Validation errors safe to display in the library editor."""


class Libraries:
    def __init__(self, path):
        self.path = path
        self.lock = RLock()
        self.scanners = {}
        self.last = {}

    def _read(self):
        try:
            return json.loads(self.path.read_text(encoding='utf-8'))
        except FileNotFoundError:
            return {}

    def _write(self, entries):
        self.path.parent.mkdir(parents=True, exist_ok=True)
        tmp = NamedTemporaryFile('w', dir=self.path.parent, encoding='utf-8', delete=False)
        try:
            with tmp:
                json.dump(entries, tmp)
            os.replace(tmp.name, self.path)
        finally:
            Path(tmp.name).unlink(missing_ok=True)

    def list(self):
        with self.lock:
            return [dict(entry, id=key) for key, entry in self._read().items()]

    def save(self, body):
        name, relative = body.get('name'), body.get('folder')
        hours, profile = body.get('hours'), body.get('profileId')
        if not (isinstance(name, str) and 0 < len(name.strip()) <= 80 and isinstance(relative, str)
                and isinstance(body.get('recursive'), bool) and isinstance(body.get('embedded'), bool)
                and type(hours) is int and hours in INTERVALS):
            raise LibraryError('Choose a name, folder and scan schedule.')
        collection_folder(relative)
        if profile is not None:
            from app.database import get_profiles_list
            if type(profile) is not int or profile <= 0 or not get_profiles_list(profile):
                raise LibraryError('Select an existing profile.')
        settings = dict(name=name.strip(), folder=relative, recursive=body['recursive'],
                        embedded=body['embedded'], hours=hours, profileId=profile)
        with self.lock:
            entries = self._read()
            key = body.get('id')
            if key is None:
                if len(entries) >= MAX_LIBRARIES:
                    raise LibraryError('Remove a saved folder before adding another.')
                key = uuid4().hex
            elif not isinstance(key, str) or key not in entries:
                raise LibraryError('Unknown library.')
            if any(k != key and e['name'].casefold() == settings['name'].casefold() for k, e in entries.items()):
                raise LibraryError('Choose a different library name.')
            entries[key] = settings
            self._write(entries)
            self._invalidate(key)
            return key

    def _invalidate(self, key):
        previous = self.scanners.pop(key, None)
        if previous:
            previous.retire()
        self.last.pop(key, None)

    def remove(self, key):
        with self.lock:
            entries = self._read()
            if key not in entries:
                raise LibraryError('Unknown library.')
            del entries[key]
            self._write(entries)
            self._invalidate(key)

    def scanner(self, key):
        with self.lock:
            if key not in self._read():
                raise LibraryError('Unknown library.')
            if key not in self.scanners:
                self.scanners[key] = Collection()
            return self.scanners[key]

    def by_scan(self, scan_id):
        with self.lock:
            return next((job for job in self.scanners.values() if job.current_id == scan_id), None)

    def start(self, key):
        with self.lock:
            job = self.scanner(key)
            params = self._read()[key]
            if job.start(params['folder'], params['recursive'], params['embedded'], params['profileId']):
                self.last[key] = time.monotonic()
                return True
            return False

    def scheduled(self):
        from utilities.folder_actions import in_use
        # Pace scans on small NAS boxes. Retry unavailable mounts on a later pass.
        with self.lock:
            if any(job.snapshot()['status'] == 'scanning' for job in self.scanners.values()):
                return
            for key, entry in self._read().items():
                if not entry['hours'] or time.monotonic() - self.last.get(key, float('-inf')) < entry['hours'] * 3600:
                    continue
                existing = self.scanners.get(key)
                if existing and existing.current_id and in_use(existing.current_id):
                    continue
                try:
                    if self.start(key):
                        break
                except (OSError, RuntimeError, ValueError):
                    logging.warning('Cannot refresh saved folder %s. Check the media mount and language profile.', key)


def _config_file():
    from app.get_args import args
    return Path(args.config_dir) / 'config' / 'folder-libraries.json'


libraries = Libraries(_config_file())
