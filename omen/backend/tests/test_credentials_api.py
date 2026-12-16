import os
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from omen.credentials import PROVIDERS, CredentialsStore
from omen.main import create_app


@pytest.fixture(autouse=True)
def _isolate_provider_env() -> Iterator[None]:
    """Snapshot and clear provider env vars so tests never leak into each other."""
    saved = {env_var: os.environ.get(env_var) for env_var in PROVIDERS.values()}
    for env_var in PROVIDERS.values():
        os.environ.pop(env_var, None)
    try:
        yield
    finally:
        for env_var, value in saved.items():
            if value is None:
                os.environ.pop(env_var, None)
            else:
                os.environ[env_var] = value


def test_credentials_report_masked_status_and_never_plaintext(
    tmp_path: Path,
) -> None:
    client = TestClient(create_app(workspace_dir=tmp_path / "workspace"))

    # Nothing configured yet.
    res = client.get("/api/credentials")
    assert res.status_code == 200
    statuses = res.json()["providers"]
    for provider in [
        "openai",
        "anthropic",
        "openrouter",
        "gemini",
        "custom-openai-compatible",
        "elevenlabs",
    ]:
        assert provider in statuses
        assert statuses[provider] is False

    # Store a key: status flips to configured, plaintext never returned.
    res = client.put(
        "/api/credentials/openai",
        json={"key": "sk-test1234567890abcdef"},
    )
    assert res.status_code == 200
    assert res.json()["providers"]["openai"] is True
    assert "sk-test1234567890abcdef" not in str(res.json())

    # All other providers remain unconfigured.
    for provider in ["anthropic", "elevenlabs"]:
        assert res.json()["providers"][provider] is False

    # Clearing the key flips status back.
    res = client.delete("/api/credentials/openai")
    assert res.status_code == 204
    assert client.get("/api/credentials").json()["providers"]["openai"] is False

    # Unknown provider returns 404.
    assert client.put("/api/credentials/not-a-provider", json={"key": "x"}).status_code == 404
    assert client.delete("/api/credentials/not-a-provider").status_code == 404


def test_credential_test_without_key_reports_not_configured(tmp_path: Path) -> None:
    client = TestClient(create_app(workspace_dir=tmp_path / "workspace"))
    res = client.post("/api/credentials/anthropic/test")
    assert res.status_code == 200
    body = res.json()
    assert body["ok"] is False
    assert body["provider"] == "anthropic"
    assert "No API key stored" in body["detail"]


def test_credential_persists_to_gitignored_file_outside_campaign_data(
    tmp_path: Path,
) -> None:
    workspace = tmp_path / "workspace"
    client = TestClient(create_app(workspace_dir=workspace))
    client.put(
        "/api/credentials/elevenlabs",
        json={"key": "sk_live_test"},
    )

    credentials_file = workspace / "credentials.json"
    assert credentials_file.is_file()
    # Campaign markdown data is stored under campaigns/, not alongside credentials.
    assert not (workspace / "credentials.json").read_text().endswith("---\n")

    # A fresh client against the same workspace still sees the stored key.
    client2 = TestClient(create_app(workspace_dir=workspace))
    assert client2.get("/api/credentials").json()["providers"]["elevenlabs"] is True


def test_unknown_provider_test_returns_404(tmp_path: Path) -> None:
    client = TestClient(create_app(workspace_dir=tmp_path / "workspace"))
    assert client.post("/api/credentials/not-a-provider/test").status_code == 404


def test_custom_openai_compatible_test_cannot_run_without_api_base(
    tmp_path: Path,
) -> None:
    client = TestClient(create_app(workspace_dir=tmp_path / "workspace"))
    client.put(
        "/api/credentials/custom-openai-compatible",
        json={"key": "sk-test"},
    )
    res = client.post("/api/credentials/custom-openai-compatible/test")
    assert res.status_code == 200
    assert res.json()["ok"] is False
    assert "api_base" in res.json()["detail"]


def test_clearing_stored_key_restores_env_fallback(
    tmp_path: Path,
) -> None:
    os.environ["OPENAI_API_KEY"] = "sk-out-of-band"
    client = TestClient(create_app(workspace_dir=tmp_path / "workspace"))

    # Clearing when no stored key exists preserves the out-of-band env var.
    res = client.delete("/api/credentials/openai")
    assert res.status_code == 204
    assert os.environ.get("OPENAI_API_KEY") == "sk-out-of-band"

    # Storing a key overrides env; clearing it restores the out-of-band env var.
    client.put("/api/credentials/openai", json={"key": "sk-stored"})
    assert os.environ.get("OPENAI_API_KEY") == "sk-stored"

    res = client.delete("/api/credentials/openai")
    assert res.status_code == 204
    assert os.environ.get("OPENAI_API_KEY") == "sk-out-of-band"


def test_custom_openai_compatible_test_succeeds_with_api_base(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    captured: list[tuple[str, str | None]] = []

    class _FakeResponse:
        def read(self) -> bytes:
            return b'{"data": []}'

        def __enter__(self) -> "_FakeResponse":
            return self

        def __exit__(self, *args: object) -> None:
            return None

    def _fake_urlopen(req: object, timeout: int = 10) -> _FakeResponse:
        captured.append((req.full_url, req.get_header("Authorization")))  # type: ignore[attr-defined]
        return _FakeResponse()

    monkeypatch.setattr("omen.credentials.urllib.request.urlopen", _fake_urlopen)

    client = TestClient(create_app(workspace_dir=tmp_path / "workspace"))
    put_res = client.put(
        "/api/credentials/custom-openai-compatible",
        json={"key": "sk-custom", "api_base": "https://proxy.example.com/v1/"},
    )
    assert put_res.status_code == 200
    assert put_res.json()["providers"]["custom-openai-compatible"] is True
    assert (
        put_res.json()["api_bases"]["custom-openai-compatible"] == "https://proxy.example.com/v1/"
    )

    test_res = client.post("/api/credentials/custom-openai-compatible/test")
    assert test_res.status_code == 200
    assert test_res.json() == {
        "ok": True,
        "provider": "custom-openai-compatible",
        "detail": None,
    }
    assert captured == [("https://proxy.example.com/v1/models", "Bearer sk-custom")]


@pytest.mark.parametrize("bad_url", ["file:///etc/passwd", "not-a-url", "ftp://example.com"])
def test_credentials_update_rejects_invalid_api_base(tmp_path: Path, bad_url: str) -> None:
    client = TestClient(create_app(workspace_dir=tmp_path / "workspace"))
    res = client.put(
        "/api/credentials/custom-openai-compatible",
        json={"key": "sk-custom", "api_base": bad_url},
    )
    assert res.status_code == 422


def test_whitespace_only_key_clears_and_restores_env_fallback(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("OPENAI_API_KEY", "sk-env-fallback")
    store = CredentialsStore(tmp_path / "credentials.json")
    store.set_key("openai", "sk-stored")
    assert os.environ["OPENAI_API_KEY"] == "sk-stored"

    store.set_key("openai", "   ")
    assert store.get_key("openai") is None
    assert os.environ["OPENAI_API_KEY"] == "sk-env-fallback"


def test_update_api_base_only_preserves_existing_key_and_clear_removes_both(
    tmp_path: Path,
) -> None:
    client = TestClient(create_app(workspace_dir=tmp_path / "workspace"))
    put_res = client.put(
        "/api/credentials/custom-openai-compatible",
        json={"key": "sk-custom", "api_base": "https://one.example.com/v1"},
    )
    assert put_res.status_code == 200
    assert put_res.json()["providers"]["custom-openai-compatible"] is True

    # Updating api_base without sending key must preserve the stored key.
    update_base = client.put(
        "/api/credentials/custom-openai-compatible",
        json={"api_base": "https://two.example.com/v1"},
    )
    assert update_base.status_code == 200
    assert update_base.json()["providers"]["custom-openai-compatible"] is True
    assert (
        update_base.json()["api_bases"]["custom-openai-compatible"] == "https://two.example.com/v1"
    )

    # Explicit clear removes both key and api_base.
    clear_res = client.put(
        "/api/credentials/custom-openai-compatible",
        json={"key": None},
    )
    assert clear_res.status_code == 200
    assert clear_res.json()["providers"]["custom-openai-compatible"] is False
    assert "custom-openai-compatible" not in clear_res.json()["api_bases"]
