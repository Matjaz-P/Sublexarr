"""Check a freshly started Compose container without exposing its credentials."""

import os
from pathlib import Path
import sys

sys.path.insert(0, "/app/libs")
import requests
import tesserocr
import yaml

root = "http://127.0.0.1:6767/api/system"
settings = yaml.safe_load(Path("/config/config/config.yaml").read_text())
assert settings["auth"]["type"] == "form"
assert os.getuid() != 0
assert os.statvfs("/shared/media").f_flag & os.ST_RDONLY
assert not Path("/app/.env.gemini").exists()
assert not Path("/app/subtitle-samples").exists()
assert requests.get(root + "/settings", timeout=5).status_code == 401
headers = {"X-API-KEY": settings["auth"]["apikey"]}
response = requests.get(root + "/settings", headers=headers, timeout=5)
response.raise_for_status()
translator = response.json()["translator"]
assert translator["translator_type"] == "gemini" and translator["preferred_target"] == "sl"
assert not translator["gemini_keys"] and not translator["translate_fallback_enabled"]
for language in ("slv", "eng"):
    with tesserocr.PyTessBaseAPI(lang=language) as engine:
        assert engine.GetInitLanguagesAsString() == language
print("Verified authentication, media isolation, translation defaults and both OCR models.")
