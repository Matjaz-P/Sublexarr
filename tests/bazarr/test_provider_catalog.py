"""Cross-check the web catalog against the actual loaded adapters, without HTTP."""

import inspect
from pathlib import Path
import re

from app.get_providers import get_providers_auth
from subliminal_patch.extensions import provider_registry


def test_catalog_matches_registered_providers():
    # Match each top-level ProviderInfo initializer, including one-line entries,
    # excluding nested input keys and the separate metadata integrations.
    source = (Path(__file__).parents[2] / "frontend/src/pages/Settings/Providers/list.tsx").read_text(encoding="utf-8")
    catalog = source.split("export const ProviderList:", 1)[1].split("export const IntegrationList:", 1)[0]
    keys = re.findall(r'^  \{\s*key: "([^"]+)"', catalog, flags=re.MULTILINE)
    assert len(keys) == len(set(keys))
    # Shooter is available in the inherited backend only.
    assert set(keys) == set(provider_registry.names()) - {"shooter"}


def test_every_registered_adapter_accepts_its_configured_arguments():
    # Binding catches missing mandatory arguments and unexpected options
    # without building a session, authenticating or passing real credentials.
    fields = {name: dict.fromkeys(values) for name, values in get_providers_auth().items()}
    assert set(fields) <= set(provider_registry.names())
    for name in provider_registry.names():
        adapter = provider_registry[name]
        inspect.signature(adapter).bind(**fields.get(name, {}))
        assert adapter.languages, name
        assert adapter.video_types, name
