"""Publish a complete subtitle only after the writer finishes successfully."""

import os
from contextlib import contextmanager
from pathlib import Path
from uuid import uuid4


@contextmanager
def staged_subtitle(destination, *, overwrite=True):
    target = Path(destination)
    target.parent.mkdir(parents=True, exist_ok=True)
    if not overwrite and target.exists():
        raise FileExistsError(f"Subtitle already exists: {target}")
    temporary = target.with_name(f".{uuid4().hex}{target.suffix}")
    try:
        yield str(temporary)
        if not temporary.stat().st_size:
            raise ValueError("No subtitles were written")
        if overwrite:
            os.replace(temporary, target)
        else:
            # Network shares may not support hard links. Reserve the name exclusively
            # before replacing the placeholder with the completed file.
            with target.open("xb"):
                pass
            try:
                os.replace(temporary, target)
            except OSError:
                target.unlink(missing_ok=True)
                raise
    finally:
        temporary.unlink(missing_ok=True)
