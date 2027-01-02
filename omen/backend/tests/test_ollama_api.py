from pathlib import Path
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

from omen.main import create_app


class FakeResponse:
    def __init__(self, data, status=200):
        self._data = data
        self.status = status
        self.closed = False

    def read(self):
        import json

        return json.dumps(self._data).encode("utf-8")

    def __iter__(self):
        import json

        items = self._data if isinstance(self._data, list) else [self._data]
        for item in items:
            yield (json.dumps(item) + "\n").encode("utf-8")

    def close(self):
        self.closed = True

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.close()
        return False


class FakeURLOpener:
    def __init__(self, sequences):
        self._sequences = sequences
        self.calls = []

    def __call__(self, req, timeout=None):
        self.calls.append((req.full_url, req.method, req.data, timeout))
        seq = self._sequences.pop(0)
        if isinstance(seq, Exception):
            raise seq
        return FakeResponse(seq)


def test_list_ollama_models(tmp_path: Path) -> None:
    client = TestClient(create_app(workspace_dir=tmp_path / "workspace"))
    opener = FakeURLOpener(
        [
            {
                "models": [
                    {"name": "rocinante-12b:latest", "size": 7393878016, "digest": "sha256:abc"},
                    {"name": "qwen2.5:14b"},
                ]
            }
        ]
    )
    with patch("omen.ollama.urllib.request.urlopen", opener):
        res = client.get("/api/ollama/models")
    assert res.status_code == 200
    models = res.json()
    assert len(models) == 2
    assert models[0]["name"] == "rocinante-12b:latest"
    assert models[0]["size"] == 7393878016
    assert models[1]["name"] == "qwen2.5:14b"
    assert opener.calls[0][0].endswith("/api/tags")
    assert opener.calls[0][1] == "GET"


def test_list_ollama_models_returns_502_when_unreachable(tmp_path: Path) -> None:
    from urllib.error import URLError

    client = TestClient(create_app(workspace_dir=tmp_path / "workspace"))
    opener = FakeURLOpener([URLError("connection refused")])
    with patch("omen.ollama.urllib.request.urlopen", opener):
        res = client.get("/api/ollama/models")
    assert res.status_code == 502


def _parse_sse(body: str) -> list[dict]:
    import json

    events = []
    for block in body.strip().split("\n\n"):
        for line in block.splitlines():
            if line.startswith("data: "):
                events.append(json.loads(line[6:]))
    return events


def test_pull_ollama_model(tmp_path: Path) -> None:
    import json

    client = TestClient(create_app(workspace_dir=tmp_path / "workspace"))
    opener = FakeURLOpener(
        [
            [
                {"status": "pulling manifest"},
                {
                    "status": "downloading sha256:abc",
                    "digest": "sha256:abc",
                    "total": 1000,
                    "completed": 250,
                },
                {
                    "status": "downloading sha256:abc",
                    "digest": "sha256:abc",
                    "total": 1000,
                    "completed": 1000,
                },
                {"status": "success"},
            ]
        ]
    )
    with patch("omen.ollama.urllib.request.urlopen", opener):
        res = client.post("/api/ollama/models/pull", json={"model": "rocinante-12b"})
    assert res.status_code == 200
    assert "text/event-stream" in res.headers["content-type"]
    events = _parse_sse(res.text)
    assert events[0]["status"] == "pulling manifest"
    assert events[1]["completed"] == 250
    assert events[1]["total"] == 1000
    assert events[1]["percent"] == 25
    assert events[2]["percent"] == 100
    assert events[-1]["status"] == "success"
    assert events[-1]["done"] is True
    assert events[-1]["model"] == "rocinante-12b"
    assert opener.calls[0][1] == "POST"
    assert opener.calls[0][0].endswith("/api/pull")
    assert json.loads(opener.calls[0][2]) == {"name": "rocinante-12b", "stream": True}


def test_pull_ollama_model_streams_upstream_error(tmp_path: Path) -> None:
    client = TestClient(create_app(workspace_dir=tmp_path / "workspace"))
    opener = FakeURLOpener(
        [
            [
                {"status": "pulling manifest"},
                {"error": "pull model manifest: file does not exist"},
            ]
        ]
    )
    with patch("omen.ollama.urllib.request.urlopen", opener):
        res = client.post("/api/ollama/models/pull", json={"model": "missing-model"})
    assert res.status_code == 200
    assert "text/event-stream" in res.headers["content-type"]
    events = _parse_sse(res.text)
    assert events[0]["status"] == "pulling manifest"
    assert events[-1]["error"] == "pull model manifest: file does not exist"
    assert not any(ev.get("done") for ev in events)


def test_pull_ollama_model_persists_across_disconnect_and_reattaches(tmp_path: Path) -> None:
    import json
    import threading

    from omen.ollama import OllamaPullManager

    allow_finish = threading.Event()
    started = threading.Event()

    class BlockingResponse:
        def __iter__(self):
            yield (json.dumps({"status": "pulling manifest"}) + "\n").encode("utf-8")
            yield (
                json.dumps(
                    {
                        "status": "downloading sha256:abc",
                        "digest": "sha256:abc",
                        "total": 1000,
                        "completed": 400,
                    }
                )
                + "\n"
            ).encode("utf-8")
            started.set()
            allow_finish.wait(timeout=5.0)
            yield (json.dumps({"status": "success"}) + "\n").encode("utf-8")

        def close(self):
            pass

    calls = []

    def fake_urlopen(req, timeout=None):
        calls.append(req.full_url)
        return BlockingResponse()

    manager = OllamaPullManager()
    with patch("omen.ollama.urllib.request.urlopen", fake_urlopen):
        job1, sub1 = manager.start_or_attach("rocinante-12b", base_url="http://localhost:11434")
        gen1 = manager.subscribe(job1, sub1)
        first = next(gen1)
        second = next(gen1)
        assert first["status"] == "pulling manifest"
        assert second["percent"] == 40
        # Simulate client navigating away / closing SSE stream
        gen1.close()

        assert started.wait(timeout=2.0)
        active = manager.active_pulls()
        assert len(active) == 1
        assert active[0]["model"] == "rocinante-12b"
        assert active[0]["percent"] == 40

        # Reattaching should reuse the in-flight job without calling Ollama again
        job2, sub2 = manager.start_or_attach("rocinante-12b", base_url="http://localhost:11434")
        assert job2 is job1
        assert len(calls) == 1

        allow_finish.set()
        reattached_events = list(manager.subscribe(job2, sub2))
        assert reattached_events[0]["percent"] == 40
        assert reattached_events[-1]["done"] is True
        assert manager.active_pulls() == []


def test_delete_ollama_model(tmp_path: Path) -> None:
    client = TestClient(create_app(workspace_dir=tmp_path / "workspace"))
    opener = FakeURLOpener([None])
    with patch("omen.ollama.urllib.request.urlopen", opener):
        res = client.delete("/api/ollama/models/qwen2.5:14b")
    assert res.status_code == 204
    assert opener.calls[0][1] == "DELETE"
    assert opener.calls[0][0].endswith("/api/delete")
    import json

    assert json.loads(opener.calls[0][2]) == {"name": "qwen2.5:14b"}


def test_delete_ollama_model_rejects_blank_and_overlong_names(tmp_path: Path) -> None:
    client = TestClient(create_app(workspace_dir=tmp_path / "workspace"))
    opener = FakeURLOpener([])
    with patch("omen.ollama.urllib.request.urlopen", opener):
        blank_res = client.delete("/api/ollama/models/%20%20%20")
        long_res = client.delete(f"/api/ollama/models/{'a' * 201}")
    assert blank_res.status_code == 422
    assert long_res.status_code == 422
    assert opener.calls == []


def test_ollama_status_reports_unavailable_when_down(tmp_path: Path) -> None:
    client = TestClient(create_app(workspace_dir=tmp_path / "workspace"))
    from urllib.error import URLError

    opener = FakeURLOpener([URLError("connection refused")])
    with patch("omen.ollama.urllib.request.urlopen", opener):
        res = client.get("/api/ollama/status")
    assert res.status_code == 200
    assert res.json()["available"] is False
    assert "localhost:11434" in res.json()["base_url"]


def test_ollama_status_reports_available_when_up(tmp_path: Path) -> None:
    client = TestClient(create_app(workspace_dir=tmp_path / "workspace"))
    opener = FakeURLOpener([{"models": []}])
    with patch("omen.ollama.urllib.request.urlopen", opener):
        res = client.get("/api/ollama/status")
    assert res.status_code == 200
    assert res.json()["available"] is True


def test_assign_ollama_tier_prefixes_and_applies_across_profiles(tmp_path: Path) -> None:
    from omen.llm import _build_completion_kwargs, is_local_model

    client = TestClient(create_app(workspace_dir=tmp_path / "workspace"))
    opener = FakeURLOpener([{"models": []}, {"models": []}, {"models": []}])
    with patch("omen.ollama.urllib.request.urlopen", opener):
        # Plain Ollama model name
        plain_res = client.put(
            "/api/ollama/tier/synthesis",
            json={"tier": "synthesis", "model": "llama3.1:8b"},
        )
        assert plain_res.status_code == 200
        assert plain_res.json()["global_overrides"]["synthesis"] == "ollama/llama3.1:8b"
        assert plain_res.json()["profile_overrides"] == {}

        # Namespaced Ollama model name (e.g. HammerAI/rocinante-v1.1:latest)
        ns_res = client.put(
            "/api/ollama/tier/npc_dialogue",
            json={"tier": "npc_dialogue", "model": "HammerAI/rocinante-v1.1:latest"},
        )
        assert ns_res.status_code == 200
        config = ns_res.json()
        assert config["mode"] == "local"
        assert config["api_base"] == "http://localhost:11434"
        assert config["global_overrides"]["npc_dialogue"] == "ollama/HammerAI/rocinante-v1.1:latest"
        assert config["profile_overrides"] == {}

        # Already-prefixed model must not be double-prefixed
        prefixed_res = client.put(
            "/api/ollama/tier/npc_dialogue",
            json={"tier": "npc_dialogue", "model": "ollama/HammerAI/rocinante-v1.1:latest"},
        )
        assert prefixed_res.status_code == 200
        assert (
            prefixed_res.json()["global_overrides"]["npc_dialogue"]
            == "ollama/HammerAI/rocinante-v1.1:latest"
        )

    # Resolves across all System Profiles (not only generic)
    resolved_body: dict[str, object] = {}
    for profile_id in ("generic", "dnd5e"):
        eff = client.get(f"/api/llm/config/effective?system_profile={profile_id}")
        assert eff.status_code == 200
        resolved_body = eff.json()
        assert resolved_body["npc_dialogue"] == "ollama/HammerAI/rocinante-v1.1:latest"
        assert resolved_body["synthesis"] == "ollama/llama3.1:8b"
        assert resolved_body["api_base"] == "http://localhost:11434"

    # LiteLLM kwargs recognize the resolved model as local and include api_base
    assigned_model = str(resolved_body["npc_dialogue"])
    assigned_api_base = str(resolved_body["api_base"])
    assert is_local_model(assigned_model) is True
    kwargs = _build_completion_kwargs(
        assigned_model,
        [{"role": "user", "content": "Hello"}],
        api_base=assigned_api_base,
        temperature=0.7,
        stream=False,
    )
    assert kwargs["model"] == "ollama/HammerAI/rocinante-v1.1:latest"
    assert kwargs["api_base"] == "http://localhost:11434"


def test_assign_ollama_tier_updates_existing_profile_overrides(tmp_path: Path) -> None:
    client = TestClient(create_app(workspace_dir=tmp_path / "workspace"))
    assert (
        client.put(
            "/api/llm/config",
            json={"profile_overrides": {"dnd5e": {"npc_dialogue": "anthropic/claude-3-5-sonnet"}}},
        ).status_code
        == 200
    )

    opener = FakeURLOpener([{"models": []}])
    with patch("omen.ollama.urllib.request.urlopen", opener):
        res = client.put(
            "/api/ollama/tier/npc_dialogue",
            json={"tier": "npc_dialogue", "model": "HammerAI/rocinante-v1.1:latest"},
        )
    assert res.status_code == 200
    config = res.json()
    assert config["global_overrides"]["npc_dialogue"] == "ollama/HammerAI/rocinante-v1.1:latest"
    assert (
        config["profile_overrides"]["dnd5e"]["npc_dialogue"]
        == "ollama/HammerAI/rocinante-v1.1:latest"
    )
    for profile_id in ("generic", "dnd5e"):
        eff = client.get(f"/api/llm/config/effective?system_profile={profile_id}")
        assert eff.status_code == 200
        assert eff.json()["npc_dialogue"] == "ollama/HammerAI/rocinante-v1.1:latest"


def test_assign_ollama_tier_uses_configured_base_url(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setenv("OMEN_OLLAMA_BASE_URL", "http://ollama:11434/")
    client = TestClient(create_app(workspace_dir=tmp_path / "workspace"))
    opener = FakeURLOpener([{"models": []}])
    with patch("omen.ollama.urllib.request.urlopen", opener):
        res = client.put(
            "/api/ollama/tier/npc_dialogue",
            json={"tier": "npc_dialogue", "model": "rocinante-12b"},
        )
    assert res.status_code == 200
    assert res.json()["api_base"] == "http://ollama:11434"


def test_assign_ollama_tier_returns_502_when_unreachable(tmp_path: Path) -> None:
    from urllib.error import URLError

    client = TestClient(create_app(workspace_dir=tmp_path / "workspace"))
    opener = FakeURLOpener([URLError("connection refused")])
    with patch("omen.ollama.urllib.request.urlopen", opener):
        res = client.put(
            "/api/ollama/tier/npc_dialogue",
            json={"tier": "npc_dialogue", "model": "rocinante-12b"},
        )
    assert res.status_code == 502


def test_assign_ollama_tier_validation_failures(tmp_path: Path) -> None:
    client = TestClient(create_app(workspace_dir=tmp_path / "workspace"))

    blank_res = client.put(
        "/api/ollama/tier/npc_dialogue",
        json={"tier": "npc_dialogue", "model": "   "},
    )
    assert blank_res.status_code == 422

    mismatched_res = client.put(
        "/api/ollama/tier/npc_dialogue",
        json={"tier": "synthesis", "model": "rocinante-12b"},
    )
    assert mismatched_res.status_code == 400

    unknown_res = client.put(
        "/api/ollama/tier/not_a_tier",
        json={"tier": "not_a_tier", "model": "rocinante-12b"},
    )
    assert unknown_res.status_code == 422


def test_pull_ollama_model_validation_and_502(tmp_path: Path) -> None:
    from urllib.error import URLError

    client = TestClient(create_app(workspace_dir=tmp_path / "workspace"))

    blank_res = client.post("/api/ollama/models/pull", json={"model": "   "})
    assert blank_res.status_code == 422

    opener = FakeURLOpener([URLError("connection refused")])
    with patch("omen.ollama.urllib.request.urlopen", opener):
        res = client.post("/api/ollama/models/pull", json={"model": "rocinante-12b"})
    assert res.status_code == 502


def test_ollama_routes_use_gui_base_url_over_env_and_fallback_on_clear(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("OMEN_OLLAMA_BASE_URL", "http://env-ollama:11434")
    client = TestClient(create_app(workspace_dir=tmp_path / "workspace"))

    # Save GUI-configured Ollama base URL
    assert (
        client.put(
            "/api/llm/config", json={"ollama_base_url": "http://gui-ollama:11434"}
        ).status_code
        == 200
    )

    opener = FakeURLOpener(
        [
            {"models": [{"name": "llama3.1:8b"}]},  # /api/ollama/status
            {"models": [{"name": "llama3.1:8b"}]},  # /api/ollama/models
            [{"status": "success"}],  # /api/ollama/models/pull
            None,  # /api/ollama/models/{name}
            {"models": [{"name": "llama3.1:8b"}]},  # /api/ollama/tier/{tier}
        ]
    )
    with patch("omen.ollama.urllib.request.urlopen", opener):
        status_res = client.get("/api/ollama/status")
        assert status_res.status_code == 200
        assert status_res.json() == {"available": True, "base_url": "http://gui-ollama:11434"}

        assert client.get("/api/ollama/models").status_code == 200
        assert (
            client.post("/api/ollama/models/pull", json={"model": "llama3.1:8b"}).status_code == 200
        )
        assert client.delete("/api/ollama/models/llama3.1:8b").status_code == 204
        tier_res = client.put(
            "/api/ollama/tier/npc_dialogue",
            json={"tier": "npc_dialogue", "model": "ollama/llama3.1:8b"},
        )
        assert tier_res.status_code == 200
        assert tier_res.json()["api_base"] == "http://gui-ollama:11434"

    assert [call[0] for call in opener.calls] == [
        "http://gui-ollama:11434/api/tags",
        "http://gui-ollama:11434/api/tags",
        "http://gui-ollama:11434/api/pull",
        "http://gui-ollama:11434/api/delete",
        "http://gui-ollama:11434/api/tags",
    ]

    # Clear GUI-saved ollama_base_url -> falls back to env var
    assert client.put("/api/llm/config", json={"ollama_base_url": None}).status_code == 200
    fallback_opener = FakeURLOpener([{"models": []}])
    with patch("omen.ollama.urllib.request.urlopen", fallback_opener):
        status_res = client.get("/api/ollama/status")
    assert status_res.status_code == 200
    assert status_res.json() == {"available": True, "base_url": "http://env-ollama:11434"}
    assert fallback_opener.calls[0][0] == "http://env-ollama:11434/api/tags"
