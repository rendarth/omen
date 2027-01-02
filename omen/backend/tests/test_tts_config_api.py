from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from omen.main import create_app


def test_get_tts_config_defaults_and_env_fallback(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.delenv("OMEN_LOCAL_TTS_URL", raising=False)
    monkeypatch.delenv("OMEN_PIPER_MODEL", raising=False)

    client = TestClient(create_app(workspace_dir=tmp_path))

    resp = client.get("/api/tts/config")
    assert resp.status_code == 200
    assert resp.json() == {
        "local_tts_url": None,
        "piper_model": None,
        "local_tts_url_source": "unset",
        "piper_model_source": "unset",
    }

    monkeypatch.setenv("OMEN_LOCAL_TTS_URL", "http://localhost:8880")
    monkeypatch.setenv("OMEN_PIPER_MODEL", "/models/en_US-lessac-medium.onnx")

    resp = client.get("/api/tts/config")
    assert resp.status_code == 200
    assert resp.json() == {
        "local_tts_url": "http://localhost:8880",
        "piper_model": "/models/en_US-lessac-medium.onnx",
        "local_tts_url_source": "env",
        "piper_model_source": "env",
    }


def test_put_tts_config_persists_and_overrides_env_precedence(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("OMEN_LOCAL_TTS_URL", "http://env-tts:8880")
    monkeypatch.setenv("OMEN_PIPER_MODEL", "/env/piper.onnx")

    client = TestClient(create_app(workspace_dir=tmp_path))

    # Partial update: only local_tts_url is saved via GUI; piper_model stays on env fallback.
    resp = client.put(
        "/api/tts/config",
        json={"local_tts_url": "http://gui-tts:9000"},
    )
    assert resp.status_code == 200
    assert resp.json() == {
        "local_tts_url": "http://gui-tts:9000",
        "piper_model": "/env/piper.onnx",
        "local_tts_url_source": "gui",
        "piper_model_source": "env",
    }

    # Partial update: now save piper_model via GUI; local_tts_url remains preserved.
    resp = client.put(
        "/api/tts/config",
        json={"piper_model": "/gui/piper.onnx"},
    )
    assert resp.status_code == 200
    assert resp.json() == {
        "local_tts_url": "http://gui-tts:9000",
        "piper_model": "/gui/piper.onnx",
        "local_tts_url_source": "gui",
        "piper_model_source": "gui",
    }

    # Persists across app restarts (fresh TestClient pointing at same workspace).
    restarted = TestClient(create_app(workspace_dir=tmp_path))
    assert restarted.get("/api/tts/config").json() == {
        "local_tts_url": "http://gui-tts:9000",
        "piper_model": "/gui/piper.onnx",
        "local_tts_url_source": "gui",
        "piper_model_source": "gui",
    }

    # Invalid URL is rejected with 422.
    bad = client.put("/api/tts/config", json={"local_tts_url": "ftp://bad-scheme:8880"})
    assert bad.status_code == 422


@pytest.mark.parametrize(
    "bad_model",
    [
        "--evil-flag",
        "-m",
        "/models/voice\x00.onnx",
        "/models/voice\n.onnx",
        "a" * 513,
    ],
)
def test_put_tts_config_rejects_invalid_piper_model(
    tmp_path: Path,
    bad_model: str,
) -> None:
    client = TestClient(create_app(workspace_dir=tmp_path))
    resp = client.put("/api/tts/config", json={"piper_model": bad_model})
    assert resp.status_code == 422


def test_clear_tts_config_falls_back_to_env_or_unset(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("OMEN_LOCAL_TTS_URL", "http://env-tts:8880")
    monkeypatch.delenv("OMEN_PIPER_MODEL", raising=False)

    client = TestClient(create_app(workspace_dir=tmp_path))

    client.put(
        "/api/tts/config",
        json={
            "local_tts_url": "http://gui-tts:9000",
            "piper_model": "/gui/piper.onnx",
        },
    )

    # Clearing a single field via empty string reverts only that field.
    resp = client.put("/api/tts/config", json={"local_tts_url": ""})
    assert resp.status_code == 200
    assert resp.json() == {
        "local_tts_url": "http://env-tts:8880",
        "piper_model": "/gui/piper.onnx",
        "local_tts_url_source": "env",
        "piper_model_source": "gui",
    }

    # Re-save local_tts_url, then DELETE /api/tts/config clears all GUI overrides.
    client.put("/api/tts/config", json={"local_tts_url": "http://gui-tts:9001"})
    cleared = client.delete("/api/tts/config")
    assert cleared.status_code == 200
    assert cleared.json() == {
        "local_tts_url": "http://env-tts:8880",
        "piper_model": None,
        "local_tts_url_source": "env",
        "piper_model_source": "unset",
    }

    # And without env vars, both are unset.
    monkeypatch.delenv("OMEN_LOCAL_TTS_URL", raising=False)
    assert client.get("/api/tts/config").json() == {
        "local_tts_url": None,
        "piper_model": None,
        "local_tts_url_source": "unset",
        "piper_model_source": "unset",
    }


def test_local_tts_provider_uses_gui_over_env_at_runtime(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from omen.models import TTSConfigUpdate
    from omen.tts import AudioChunk, LocalTTSProvider, TTSConfigStore

    monkeypatch.setenv("OMEN_LOCAL_TTS_URL", "http://env-tts:8880")
    monkeypatch.setenv("OMEN_PIPER_MODEL", "/env/piper.onnx")

    store = TTSConfigStore(tmp_path)
    provider = LocalTTSProvider(config_store=store)

    requested_urls: list[str] = []

    def fake_post_json_audio(url: str, payload: dict[str, object], **kwargs: object) -> AudioChunk:
        requested_urls.append(url)
        return AudioChunk(audio=b"RIFF", media_type="audio/wav")

    monkeypatch.setattr("omen.tts._post_json_audio", fake_post_json_audio)

    # Without GUI override, uses env fallback.
    provider.synthesize("Hello")
    assert requested_urls == ["http://env-tts:8880/v1/audio/speech"]

    # GUI override takes precedence over env immediately.
    store.update(TTSConfigUpdate(local_tts_url="http://gui-tts:9000"))
    provider.synthesize("Hello again")
    assert requested_urls[-1] == "http://gui-tts:9000/v1/audio/speech"

    # Clearing GUI override falls back to env again.
    store.update(TTSConfigUpdate(local_tts_url=""))
    provider.synthesize("Back to env")
    assert requested_urls[-1] == "http://env-tts:8880/v1/audio/speech"

    # Piper model precedence when no local_tts_url is configured.
    monkeypatch.delenv("OMEN_LOCAL_TTS_URL", raising=False)
    monkeypatch.setattr("omen.tts.shutil.which", lambda name: "/usr/bin/piper")
    called_models: list[str] = []

    def fake_synthesize_piper(
        self: LocalTTSProvider,
        piper_bin: str,
        model: str,
        text: str,
        *,
        speaker: str | None = None,
    ) -> AudioChunk:
        called_models.append(model)
        return AudioChunk(audio=b"RIFF", media_type="audio/wav")

    monkeypatch.setattr(LocalTTSProvider, "_synthesize_piper", fake_synthesize_piper)

    provider.synthesize("Piper env")
    assert called_models == ["/env/piper.onnx"]

    store.update(TTSConfigUpdate(piper_model="/gui/piper.onnx"))
    provider.synthesize("Piper gui")
    assert called_models[-1] == "/gui/piper.onnx"
