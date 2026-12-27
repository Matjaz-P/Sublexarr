"""Offline checks for authenticated searches and signed links, using synthetic data."""

from types import SimpleNamespace
from unittest.mock import Mock

import pytest
import requests
from dogpile.cache import make_region
from subliminal.exceptions import AuthenticationError, ProviderError, ServiceUnavailable
from subliminal_patch.providers import opensubtitlescom as oscom
from subzero.language import Language

API = "https://api.opensubtitles.com/api/v1/"
VIP = "https://vip-api.opensubtitles.com/api/v1/"


@pytest.fixture
def provider(monkeypatch, requests_mock):
    monkeypatch.setattr(oscom, "region", make_region().configure("dogpile.cache.memory"))
    monkeypatch.setattr(oscom, "time", SimpleNamespace(time=lambda: 0, sleep=lambda _: None))
    result = oscom.OpenSubtitlesComProvider("test-user", "test-password", api_key="example-key")
    yield result
    result.terminate()


def test_expired_login_returns_the_new_search_results(provider, requests_mock, movies):
    oscom.region.set("oscom_server", "api.opensubtitles.com")
    oscom.region.set("oscom_token", "expired")
    provider.initialize()
    requests_mock.get(API + "subtitles", status_code=401)
    requests_mock.post(API + "login", json={"token": "new", "base_url": "vip-api.opensubtitles.com"})
    requests_mock.get(VIP + "subtitles", json={"data": []})
    assert provider.list_subtitles(movies["dune"], {Language("slv"), Language("eng")}) == []
    assert [r.method for r in requests_mock.request_history] == ["GET", "POST", "GET"]
    assert requests_mock.last_request.qs["languages"] == ["en,sl"]
    assert requests_mock.last_request.headers["Authorization"] == "Bearer new"


def test_rejected_login_does_not_retry_password(provider, requests_mock):
    requests_mock.post(API + "login", status_code=401)
    with pytest.raises(AuthenticationError):
        provider.initialize()
    assert requests_mock.call_count == 1


def test_invalid_session_is_not_partially_cached(provider, requests_mock):
    requests_mock.post(API + "login", json={"token": "missing-server"})
    with pytest.raises(ProviderError, match="login response"):
        provider.initialize()
    assert oscom.region.get("oscom_token") is oscom.NO_VALUE


def test_vip_cache_restores_authorization_but_file_host_gets_no_credentials(provider, requests_mock):
    oscom.region.set("oscom_token", "test-token")
    oscom.region.set("oscom_server", "vip-api.opensubtitles.com")
    provider.initialize()
    assert provider.session.headers["Authorization"] == "Bearer test-token"
    url = "https://files.example.invalid/sample"
    requests_mock.post(VIP + "download", json={"link": url})
    requests_mock.get(url, content=b"synthetic test data")
    subtitle = SimpleNamespace(file_id=1)
    provider.download_subtitle(subtitle)
    assert subtitle.content == b"synthetic test data"
    api, file_request = requests_mock.request_history
    assert api.headers["Api-Key"] == "example-key"
    assert api.headers["Authorization"] == "Bearer test-token"
    assert "Api-Key" not in file_request.headers
    assert "Authorization" not in file_request.headers


def test_timeout_is_not_returned_as_an_empty_result(provider):
    with pytest.raises(ServiceUnavailable):
        provider.checked(Mock(side_effect=requests.Timeout()))


def test_unrecognized_api_host_from_login_is_rejected(provider, requests_mock):
    requests_mock.post(API + "login", json={"token": "sample", "base_url": "files.example.invalid"})
    with pytest.raises(ProviderError, match="login response"):
        provider.initialize()
    assert oscom.region.get("oscom_server") is oscom.NO_VALUE
    assert provider.server_url() == API


def test_unrecognized_cached_host_falls_back_to_standard_login(provider, requests_mock):
    oscom.region.set("oscom_server", "files.example.invalid")
    oscom.region.set("oscom_token", "old")
    requests_mock.post(API + "login", json={"token": "sample", "base_url": "api.opensubtitles.com"})
    provider.initialize()
    assert requests_mock.call_count == 1
    assert requests_mock.last_request.url == API + "login"
    assert provider.server_url() == API


def test_gateway_retry_is_bounded_and_only_for_reads(provider, requests_mock):
    url = API + "subtitles"
    requests_mock.get(url, status_code=502)
    with pytest.raises(ServiceUnavailable):
        provider.checked(lambda: provider.session.get(url))
    assert requests_mock.call_count == 2
    requests_mock.post(API + "login", status_code=502)
    with pytest.raises(ServiceUnavailable):
        provider.initialize()
    assert requests_mock.call_count == 3


def test_api_redirect_does_not_send_credentials_to_another_host(provider, requests_mock, movies):
    requests_mock.get(API + "subtitles", status_code=302, headers={"Location": "https://files.example.invalid"})
    with pytest.raises(ProviderError, match="API redirect"):
        provider.list_subtitles(movies["dune"], {Language("slv")})
    assert requests_mock.call_count == 1
    assert requests_mock.last_request.url.startswith(API)
