from pathlib import Path

import pytest
from fakes import FakeLLMProvider
from fastapi.testclient import TestClient

from omen.llm import LLMConfigStore
from omen.main import create_app
from omen.models import LLMConfigUpdate


def test_llm_recommended_presets_and_overrides(tmp_path: Path) -> None:
    fake_llm = FakeLLMProvider()
    client = TestClient(create_app(workspace_dir=tmp_path / "workspace", llm_provider=fake_llm))

    res = client.get("/api/llm/config")
    assert res.status_code == 200
    config = res.json()
    assert config["mode"] == "cloud"
    assert "gemini-2.5-flash" in config["presets"]["npc_dialogue"]["cloud"]
    assert "llama3.1:8b" in config["presets"]["npc_dialogue"]["local"]
    assert "claude-sonnet-4" in config["presets"]["synthesis"]["cloud"]
    assert "qwen2.5:14b" in config["presets"]["synthesis"]["local"]
    assert config["presets"]["embeddings"]["cloud"] == "text-embedding-3-small"
    assert "nomic-embed-text" in config["presets"]["embeddings"]["local"]

    # Switch globally to local mode with custom api_base and per-profile override
    update = client.put(
        "/api/llm/config",
        json={
            "mode": "local",
            "api_base": "http://localhost:11434",
            "global_overrides": {"npc_dialogue": "ollama/qwen2.5:7b"},
            "profile_overrides": {
                "mork-borg": {"synthesis": "ollama/qwen2.5:32b"},
            },
        },
    )
    assert update.status_code == 200

    eff_generic = client.get("/api/llm/config/effective?system_profile=generic")
    assert eff_generic.status_code == 200
    assert eff_generic.json()["npc_dialogue"] == "ollama/qwen2.5:7b"
    assert eff_generic.json()["synthesis"] == "ollama/qwen2.5:14b"
    assert eff_generic.json()["embeddings"] == "ollama/nomic-embed-text"
    assert eff_generic.json()["api_base"] == "http://localhost:11434"

    eff_mb = client.get("/api/llm/config/effective?system_profile=mork-borg")
    assert eff_mb.status_code == 200
    assert eff_mb.json()["synthesis"] == "ollama/qwen2.5:32b"
    assert eff_mb.json()["npc_dialogue"] == "ollama/qwen2.5:7b"

    # Unknown override tier keys are rejected with 422
    bad_tier = client.put(
        "/api/llm/config",
        json={"global_overrides": {"unknown_tier": "ollama/llama3.1:8b"}},
    )
    assert bad_tier.status_code == 422

    bad_profile_tier = client.put(
        "/api/llm/config",
        json={"profile_overrides": {"mork-borg": {"bogus": "ollama/llama3.1:8b"}}},
    )
    assert bad_profile_tier.status_code == 422

    # Invalid mode and non-http(s) api_base are rejected at the Pydantic boundary
    assert client.put("/api/llm/config", json={"mode": "hybrid"}).status_code == 422
    for invalid_base in ("not-a-url", "file:///etc/passwd", "ftp://localhost:11434"):
        assert client.put("/api/llm/config", json={"api_base": invalid_base}).status_code == 422

    # Blank api_base clears the override; valid https api_base is preserved
    cleared = client.put("/api/llm/config", json={"api_base": "   "})
    assert cleared.status_code == 200
    assert cleared.json()["api_base"] is None

    https_ok = client.put("/api/llm/config", json={"api_base": "https://llm.local:8080/v1"})
    assert https_ok.status_code == 200
    assert https_ok.json()["api_base"] == "https://llm.local:8080/v1"


def test_npc_dialogue_streams_and_spoiler_gate_strips_dm_only_context(
    tmp_path: Path,
) -> None:
    workspace = tmp_path / "workspace"
    fake_llm = FakeLLMProvider(tokens=["The harbor ", "is watched."])
    client = TestClient(create_app(workspace_dir=workspace, llm_provider=fake_llm))

    camp = client.post(
        "/api/campaigns",
        json={"name": "Saltmarsh", "description": "PUBLIC_CAMPAIGN_DESC"},
    )
    assert camp.status_code == 201
    slug = camp.json()["slug"]

    # Append both public lore, npc-scoped blocks, and a DM Only section to campaign.md
    campaign_md = workspace / slug / "campaign.md"
    campaign_md.write_text(
        campaign_md.read_text(encoding="utf-8")
        + "\n## World Lore\n\nPUBLIC_WORLD_LORE\n"
        + "\n<!-- npc:other-npc -->\nSECRET_OTHER_NPC_BLOCK\n<!-- /npc:other-npc -->\n"
        + "\n<!-- npc:captain-vorn -->\nPUBLIC_VORN_SCOPED_NOTE\n<!-- /npc:captain-vorn -->\n"
        + "\n## DM Only\n\nSECRET_CAMPAIGN_TWIST\n",
        encoding="utf-8",
    )

    # Speaking NPC
    npc_res = client.post(
        f"/api/campaigns/{slug}/npcs",
        json={
            "name": "Captain Vorn",
            "role": "Harbor Master",
            "visibility": "public",
            "relationships": ["Smugglers Guild"],
            "public_knowledge": "PUBLIC_NPC_FACT",
            "dm_only_notes": "SECRET_NPC_BETRAYAL",
        },
    )
    assert npc_res.status_code == 201
    npc_slug = npc_res.json()["slug"]

    # Hidden DM-only NPC
    assert (
        client.post(
            f"/api/campaigns/{slug}/npcs",
            json={
                "name": "Shadow Broker",
                "visibility": "dm-only",
                "public_knowledge": "SECRET_HIDDEN_NPC",
            },
        ).status_code
        == 201
    )

    # Public Session with DM-only notes + hidden DM-only Session
    assert (
        client.post(
            f"/api/campaigns/{slug}/sessions",
            json={
                "title": "Dockside Arrival",
                "session_number": 1,
                "visibility": "public",
                "recap": "PUBLIC_SESSION_RECAP",
                "dm_only_notes": "SECRET_SESSION_TRAP",
            },
        ).status_code
        == 201
    )
    assert (
        client.post(
            f"/api/campaigns/{slug}/sessions",
            json={
                "title": "Secret Council",
                "session_number": 2,
                "visibility": "dm-only",
                "recap": "SECRET_HIDDEN_SESSION",
            },
        ).status_code
        == 201
    )

    # Public Plot Thread with DM-only notes + hidden DM-only Plot Thread
    assert (
        client.post(
            f"/api/campaigns/{slug}/plot-threads",
            json={
                "title": "Lantern Signals",
                "status": "active",
                "visibility": "public",
                "what_happened": "PUBLIC_PLOT_EVENT",
                "active_tensions": "PUBLIC_PLOT_TENSION",
                "dm_only_notes": "SECRET_PLOT_MASTERMIND",
            },
        ).status_code
        == 201
    )
    assert (
        client.post(
            f"/api/campaigns/{slug}/plot-threads",
            json={
                "title": "Kraken Pact",
                "status": "active",
                "visibility": "dm-only",
                "what_happened": "SECRET_HIDDEN_PLOT",
            },
        ).status_code
        == 201
    )

    res = client.post(
        f"/api/campaigns/{slug}/npcs/{npc_slug}/dialogue",
        json={"prompt": "What do you know about the harbor?"},
    )
    assert res.status_code == 200
    assert "text/event-stream" in res.headers["content-type"]
    body = res.text
    assert "The harbor " in body
    assert "is watched." in body

    assert len(fake_llm.calls) == 1
    call = fake_llm.calls[0]
    assert call.streamed is True
    assert "gemini-2.5-flash" in call.model

    combined_prompt = "\n".join(m["content"] for m in call.messages)
    for public_item in [
        "PUBLIC_CAMPAIGN_DESC",
        "PUBLIC_WORLD_LORE",
        "PUBLIC_VORN_SCOPED_NOTE",
        "PUBLIC_NPC_FACT",
        "PUBLIC_SESSION_RECAP",
        "PUBLIC_PLOT_EVENT",
        "PUBLIC_PLOT_TENSION",
    ]:
        assert public_item in combined_prompt, f"Missing expected public context: {public_item}"

    for secret_item in [
        "SECRET_CAMPAIGN_TWIST",
        "SECRET_OTHER_NPC_BLOCK",
        "SECRET_NPC_BETRAYAL",
        "SECRET_HIDDEN_NPC",
        "SECRET_SESSION_TRAP",
        "SECRET_HIDDEN_SESSION",
        "SECRET_PLOT_MASTERMIND",
        "SECRET_HIDDEN_PLOT",
    ]:
        assert secret_item not in combined_prompt, f"Spoiler Gate leaked secret: {secret_item}"


def test_session_and_plot_thread_synthesis(tmp_path: Path) -> None:
    fake_llm = FakeLLMProvider(tokens=["Synthesized ", "notes."])
    client = TestClient(create_app(workspace_dir=tmp_path / "workspace", llm_provider=fake_llm))

    slug = client.post(
        "/api/campaigns", json={"name": "Ironlands", "description": "Cold frontier"}
    ).json()["slug"]
    sess_slug = client.post(
        f"/api/campaigns/{slug}/sessions",
        json={
            "title": "Winter Watch",
            "session_number": 1,
            "play_log": "The party defended the gate.",
            "dm_only_notes": "The captain is a spy.",
        },
    ).json()["slug"]
    thread_slug = client.post(
        f"/api/campaigns/{slug}/plot-threads",
        json={
            "title": "Northern Siege",
            "what_happened": "Scouts spotted banners.",
            "active_tensions": "Low rations.",
        },
    ).json()["slug"]

    sess_res = client.post(
        f"/api/campaigns/{slug}/sessions/{sess_slug}/synthesize",
        json={"target": "recap", "instructions": "Keep it punchy."},
    )
    assert sess_res.status_code == 200
    assert sess_res.json()["content"] == "Synthesized notes."
    assert "claude-sonnet-4" in sess_res.json()["model"]

    thread_res = client.post(
        f"/api/campaigns/{slug}/plot-threads/{thread_slug}/synthesize",
        json={"target": "what_might_happen"},
    )
    assert thread_res.status_code == 200
    assert thread_res.json()["content"] == "Synthesized notes."
    assert len(fake_llm.calls) == 2


def test_llm_mode_gui_over_env_precedence_and_clear(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("OMEN_LLM_MODE", "local")
    client = TestClient(create_app(workspace_dir=tmp_path / "workspace"))

    # Env var acts as initial fallback when unset in GUI
    assert client.get("/api/llm/config").json()["mode"] == "local"
    assert client.get("/api/llm/config/effective").json()["mode"] == "local"

    # Updating an unrelated field must not pin the env fallback into GUI storage
    res = client.put(
        "/api/llm/config", json={"global_overrides": {"npc_dialogue": "openai/gpt-4o"}}
    )
    assert res.status_code == 200
    monkeypatch.setenv("OMEN_LLM_MODE", "cloud")
    assert client.get("/api/llm/config").json()["mode"] == "cloud"

    # GUI-saved mode takes precedence over env var
    monkeypatch.setenv("OMEN_LLM_MODE", "local")
    res = client.put("/api/llm/config", json={"mode": "cloud"})
    assert res.status_code == 200
    assert res.json()["mode"] == "cloud"
    assert client.get("/api/llm/config/effective").json()["mode"] == "cloud"

    # Clearing GUI-saved mode falls back to env var
    cleared = client.put("/api/llm/config", json={"mode": None})
    assert cleared.status_code == 200
    assert cleared.json()["mode"] == "local"
    assert client.get("/api/llm/config/effective").json()["mode"] == "local"

    # When env var is also unset, falls back to default "cloud"
    monkeypatch.delenv("OMEN_LLM_MODE", raising=False)
    assert client.get("/api/llm/config").json()["mode"] == "cloud"


def test_tier_default_models_gui_over_env_precedence_and_clear(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("OMEN_DEFAULT_NPC_DIALOGUE_MODEL", "openai/gpt-4o-mini")
    monkeypatch.setenv("OMEN_DEFAULT_SYNTHESIS_MODEL", "openai/gpt-4o")
    monkeypatch.setenv("OMEN_DEFAULT_EMBEDDINGS_MODEL", "openai/text-embedding-3-large")
    client = TestClient(create_app(workspace_dir=tmp_path / "workspace"))

    # Env vars act as fallback when GUI overrides are unset
    eff = client.get("/api/llm/config/effective").json()
    assert eff["npc_dialogue"] == "openai/gpt-4o-mini"
    assert eff["synthesis"] == "openai/gpt-4o"
    assert eff["embeddings"] == "openai/text-embedding-3-large"

    # GUI-saved per-tier defaults take precedence over env vars
    res = client.put(
        "/api/llm/config",
        json={
            "global_overrides": {
                "npc_dialogue": "gemini/gemini-2.5-pro",
                "synthesis": "anthropic/claude-opus-4-20250514",
                "embeddings": "ollama/mxbai-embed-large",
            }
        },
    )
    assert res.status_code == 200
    assert res.json()["global_overrides"] == {
        "npc_dialogue": "gemini/gemini-2.5-pro",
        "synthesis": "anthropic/claude-opus-4-20250514",
        "embeddings": "ollama/mxbai-embed-large",
    }
    eff = client.get("/api/llm/config/effective").json()
    assert eff["npc_dialogue"] == "gemini/gemini-2.5-pro"
    assert eff["synthesis"] == "anthropic/claude-opus-4-20250514"
    assert eff["embeddings"] == "ollama/mxbai-embed-large"

    # Clearing a single tier with blank string falls back to env var for that tier
    res = client.put(
        "/api/llm/config",
        json={
            "global_overrides": {
                "npc_dialogue": "   ",
                "synthesis": "anthropic/claude-opus-4-20250514",
            }
        },
    )
    assert res.status_code == 200
    assert res.json()["global_overrides"] == {"synthesis": "anthropic/claude-opus-4-20250514"}
    eff = client.get("/api/llm/config/effective").json()
    assert eff["npc_dialogue"] == "openai/gpt-4o-mini"
    assert eff["synthesis"] == "anthropic/claude-opus-4-20250514"
    assert eff["embeddings"] == "openai/text-embedding-3-large"

    # Clearing all global_overrides with null falls back to env vars, then presets when env unset
    res = client.put("/api/llm/config", json={"global_overrides": None})
    assert res.status_code == 200
    assert res.json()["global_overrides"] == {}
    assert client.get("/api/llm/config/effective").json()["synthesis"] == "openai/gpt-4o"

    monkeypatch.delenv("OMEN_DEFAULT_SYNTHESIS_MODEL", raising=False)
    assert "claude-sonnet-4" in client.get("/api/llm/config/effective").json()["synthesis"]


def test_ollama_base_url_gui_over_env_precedence_and_clear(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("OMEN_OLLAMA_BASE_URL", "http://env-ollama:11434/")
    client = TestClient(create_app(workspace_dir=tmp_path / "workspace"))

    # Env var acts as fallback when unset in GUI (trailing slash stripped)
    assert client.get("/api/llm/config").json()["ollama_base_url"] == "http://env-ollama:11434"

    # Invalid URL is rejected with 422
    for bad_url in ("not-a-url", "file:///etc/passwd", "ftp://ollama:11434"):
        assert client.put("/api/llm/config", json={"ollama_base_url": bad_url}).status_code == 422

    # GUI-saved ollama_base_url takes precedence over env var
    res = client.put(
        "/api/llm/config",
        json={"mode": "local", "ollama_base_url": "http://gui-ollama:11434/"},
    )
    assert res.status_code == 200
    assert res.json()["ollama_base_url"] == "http://gui-ollama:11434"
    eff = client.get("/api/llm/config/effective").json()
    assert eff["api_base"] == "http://gui-ollama:11434"

    # Clearing via null falls back to env var
    cleared = client.put("/api/llm/config", json={"ollama_base_url": None})
    assert cleared.status_code == 200
    assert cleared.json()["ollama_base_url"] == "http://env-ollama:11434"
    assert client.get("/api/llm/config/effective").json()["api_base"] == "http://env-ollama:11434"

    # Clearing via blank string also falls back; when env is unset, falls back to localhost default
    client.put("/api/llm/config", json={"ollama_base_url": "https://remote-ollama.local:11434"})
    assert (
        client.put("/api/llm/config", json={"ollama_base_url": "   "}).json()["ollama_base_url"]
        == "http://env-ollama:11434"
    )
    monkeypatch.delenv("OMEN_OLLAMA_BASE_URL", raising=False)
    assert client.get("/api/llm/config").json()["ollama_base_url"] == "http://localhost:11434"
    assert client.get("/api/llm/config/effective").json()["api_base"] == "http://localhost:11434"


def test_llm_config_store_respects_container_env_defaults(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("OMEN_LLM_MODE", "local")
    monkeypatch.setenv("OMEN_OLLAMA_BASE_URL", "http://ollama:11434")
    monkeypatch.setenv("OMEN_DEFAULT_NPC_DIALOGUE_MODEL", "ollama/rocinante-12b")
    monkeypatch.setenv("OMEN_DEFAULT_SYNTHESIS_MODEL", "ollama/rocinante-12b")

    store = LLMConfigStore(tmp_path)
    effective = store.resolve("dnd5e")

    assert effective.mode == "local"
    assert effective.api_base == "http://ollama:11434"
    assert effective.npc_dialogue == "ollama/rocinante-12b"
    assert effective.synthesis == "ollama/rocinante-12b"


def test_llm_config_store_saved_overrides_beat_env_defaults(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("OMEN_LLM_MODE", "local")
    monkeypatch.setenv("OMEN_OLLAMA_BASE_URL", "http://ollama:11434")
    monkeypatch.setenv("OMEN_DEFAULT_NPC_DIALOGUE_MODEL", "ollama/rocinante-12b")

    store = LLMConfigStore(tmp_path)
    store.update(
        LLMConfigUpdate(
            api_base="http://custom-ollama:11434",
            global_overrides={"npc_dialogue": "ollama/llama3.1:8b"},
        )
    )
    effective = store.resolve("dnd5e")

    assert effective.api_base == "http://custom-ollama:11434"
    assert effective.npc_dialogue == "ollama/llama3.1:8b"
