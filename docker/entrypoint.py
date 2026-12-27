"""Initialize a private, persistent configuration once, then launch Sublexarr."""

import os
from pathlib import Path
import secrets
import sys


def initialize():
    folder = Path("/config/config")
    folder.mkdir(exist_ok=True)
    config = folder / "config.yaml"
    if config.exists() or (folder / "config.ini").exists():
        return

    sys.path.insert(0, "/app/libs")
    import yaml
    from werkzeug.security import generate_password_hash

    password = secrets.token_urlsafe(24)
    defaults = {
        "general": {"ip": "0.0.0.0", "instance_name": "Sublexarr", "concurrent_jobs": 2,
                    "auto_update": False, "port": 6767},
        "analytics": {"enabled": False},
        "auth": {"type": "form", "username": "admin",
                 "password": generate_password_hash(password, method="pbkdf2:sha256:600000")},
        "sonarr": {"ip": "sonarr", "port": 8989},
        "radarr": {"ip": "radarr", "port": 7878},
        "jellyfin": {"url": "http://jellyfin:8096"},
    }
    Path("/config/initial-password").write_text(password + "\n", encoding="utf-8")
    temporary = config.with_suffix(".tmp")
    temporary.write_text(yaml.safe_dump(defaults), encoding="utf-8")
    temporary.replace(config)
    print("Sublexarr initialized. Sign in as admin with the password in /config/initial-password.")


if __name__ == "__main__":
    os.umask(0o077)
    initialize()
    os.umask(0o002)
    os.execv(sys.executable, [sys.executable, "bazarr.py", "--config", "/config", "--port", "6767"])
