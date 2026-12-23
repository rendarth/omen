from collections.abc import Iterator
from pathlib import Path

import yaml
from fastapi.testclient import TestClient

from omen.llm import LLMMessage
from omen.main import create_app


class _FakeLLM:
    def __init__(self, content: str) -> None:
        self.content = content
        self.calls: list[tuple[str, list[LLMMessage], str | None]] = []

    def complete(
        self,
        model: str,
        messages: list[LLMMessage],
        *,
        api_base: str | None = None,
        temperature: float = 0.7,
    ) -> str:
        self.calls.append((model, list(messages), api_base))
        return self.content

    def stream(
        self,
        model: str,
        messages: list[LLMMessage],
        *,
        api_base: str | None = None,
        temperature: float = 0.7,
    ) -> Iterator[str]:
        yield self.content


def test_health_endpoint_returns_ok(client: TestClient) -> None:
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_list_campaigns_returns_empty_list_on_fresh_workspace(client: TestClient) -> None:
    response = client.get("/api/campaigns")
    assert response.status_code == 200
    assert response.json() == []


def test_create_campaign_persists_markdown_and_directories_on_disk(
    client: TestClient, workspace_dir: Path
) -> None:
    response = client.post(
        "/api/campaigns",
        json={
            "name": "Curse of the Sunken Crown",
            "description": "A maritime dark-fantasy campaign.",
        },
    )
    assert response.status_code == 201
    data = response.json()
    assert data["slug"] == "curse-of-the-sunken-crown"
    assert data["name"] == "Curse of the Sunken Crown"
    assert data["description"] == "A maritime dark-fantasy campaign."
    assert data["system_profile"] == "generic"
    assert "created_at" in data

    campaign_dir = workspace_dir / "curse-of-the-sunken-crown"
    campaign_md = campaign_dir / "campaign.md"
    assert campaign_md.is_file()
    assert (campaign_dir / "sessions").is_dir()
    assert (campaign_dir / "npcs").is_dir()
    assert (campaign_dir / "plot-threads").is_dir()

    raw = campaign_md.read_text(encoding="utf-8")
    assert raw.startswith("---\n")
    _, frontmatter_text, body = raw.split("---", 2)
    meta = yaml.safe_load(frontmatter_text)
    assert meta["name"] == "Curse of the Sunken Crown"
    assert meta["slug"] == "curse-of-the-sunken-crown"
    assert meta["system_profile"] == "generic"
    assert "A maritime dark-fantasy campaign." in body


def test_list_and_retrieve_created_campaigns(client: TestClient) -> None:
    client.post(
        "/api/campaigns",
        json={"name": "Ashes of Ironhold", "description": "Grimdark siege."},
    )
    client.post(
        "/api/campaigns",
        json={"name": "Neon Rain", "description": "Cyberpunk heist."},
    )

    list_resp = client.get("/api/campaigns")
    assert list_resp.status_code == 200
    slugs = [c["slug"] for c in list_resp.json()]
    assert slugs == ["ashes-of-ironhold", "neon-rain"]

    detail_resp = client.get("/api/campaigns/ashes-of-ironhold")
    assert detail_resp.status_code == 200
    detail = detail_resp.json()
    assert detail["name"] == "Ashes of Ironhold"
    assert detail["system_profile"] == "generic"
    assert detail["markdown"].startswith("---\n")
    assert "name: Ashes of Ironhold" in detail["markdown"]
    assert "Grimdark siege." in detail["markdown"]


def test_get_unknown_campaign_returns_404(client: TestClient) -> None:
    response = client.get("/api/campaigns/does-not-exist")
    assert response.status_code == 404


def test_create_duplicate_campaign_returns_409(client: TestClient) -> None:
    first = client.post("/api/campaigns", json={"name": "Sunken Crown"})
    assert first.status_code == 201
    second = client.post("/api/campaigns", json={"name": "Sunken Crown"})
    assert second.status_code == 409


def test_create_campaign_with_blank_name_returns_422(client: TestClient) -> None:
    response = client.post("/api/campaigns", json={"name": "   "})
    assert response.status_code == 422


def test_generate_next_session_creates_draft_from_previous_session(tmp_path: Path) -> None:
    fake_llm = _FakeLLM(content="Recover the stolen crown.")
    client = TestClient(create_app(workspace_dir=tmp_path / "workspace", llm_provider=fake_llm))

    slug = client.post(
        "/api/campaigns", json={"name": "Ironlands", "description": "Cold frontier"}
    ).json()["slug"]
    previous_slug = client.post(
        f"/api/campaigns/{slug}/sessions",
        json={
            "title": "Winter Watch",
            "session_number": 1,
            "play_log": "The party defended the gate.",
            "recap": "The gate holds, but at a cost.",
        },
    ).json()["slug"]
    client.post(
        f"/api/campaigns/{slug}/plot-threads",
        json={
            "title": "Northern Siege",
            "status": "active",
            "what_happened": "Scouts spotted banners.",
        },
    ).json()["slug"]

    res = client.post(
        f"/api/campaigns/{slug}/sessions/generate-next-session",
        json={"previous_session_slug": previous_slug},
    )
    assert res.status_code == 201
    data = res.json()
    assert data["title"] == "Session 2"
    assert data["session_number"] == 2
    assert "Recover the stolen crown." in data["prep"]
    assert data["slug"] == "session-2"

    # The generated session is persisted on disk as a Markdown file.
    session_file = tmp_path / "workspace" / slug / "sessions" / f"{data['slug']}.md"
    assert session_file.is_file()
    assert "Recover the stolen crown." in session_file.read_text(encoding="utf-8")

    # The LLM was invoked with the configured synthesis model and next-session context.
    assert len(fake_llm.calls) == 1
    assert "claude-sonnet-4" in fake_llm.calls[0][0]
    combined = "\n".join(m["content"] for _, messages, _ in fake_llm.calls for m in messages)
    assert "The gate holds, but at a cost." in combined
    assert "Northern Siege" in combined


def test_generate_next_session_uses_explicit_model(tmp_path: Path) -> None:
    fake_llm = _FakeLLM(content="draft.")
    client = TestClient(create_app(workspace_dir=tmp_path / "workspace", llm_provider=fake_llm))

    slug = client.post(
        "/api/campaigns", json={"name": "Ironlands", "description": "Cold frontier"}
    ).json()["slug"]
    previous_slug = client.post(
        f"/api/campaigns/{slug}/sessions",
        json={"title": "Winter Watch", "session_number": 1},
    ).json()["slug"]

    res = client.post(
        f"/api/campaigns/{slug}/sessions/generate-next-session",
        json={
            "previous_session_slug": previous_slug,
            "model": "ollama/qwen2.5:14b",
            "instructions": "Focus on the thieves' guild ambush.",
        },
    )
    assert res.status_code == 201
    assert len(fake_llm.calls) == 1
    assert fake_llm.calls[0][0] == "ollama/qwen2.5:14b"
    combined = "\n".join(m["content"] for _, messages, _ in fake_llm.calls for m in messages)
    assert "Focus on the thieves' guild ambush." in combined


def test_generate_next_session_404_for_unknown_campaign_or_session(client: TestClient) -> None:
    res = client.post(
        "/api/campaigns/no-such-campaign/sessions/generate-next-session",
        json={"previous_session_slug": "some-session"},
    )
    assert res.status_code == 404

    slug = client.post("/api/campaigns", json={"name": "Ironlands"}).json()["slug"]
    res = client.post(
        f"/api/campaigns/{slug}/sessions/generate-next-session",
        json={"previous_session_slug": "no-such-session"},
    )
    assert res.status_code == 404


def test_generate_next_session_422_for_invalid_payload(client: TestClient) -> None:
    slug = client.post("/api/campaigns", json={"name": "Ironlands"}).json()["slug"]

    # Blank previous_session_slug
    res = client.post(
        f"/api/campaigns/{slug}/sessions/generate-next-session",
        json={"previous_session_slug": "   "},
    )
    assert res.status_code == 422

    # Empty previous_session_slug
    res = client.post(
        f"/api/campaigns/{slug}/sessions/generate-next-session",
        json={"previous_session_slug": ""},
    )
    assert res.status_code == 422

    # Missing previous_session_slug
    res = client.post(
        f"/api/campaigns/{slug}/sessions/generate-next-session",
        json={},
    )
    assert res.status_code == 422


def test_create_campaign_persists_tone_seeds_agents_and_creates_session_0(
    client: TestClient, workspace_dir: Path
) -> None:
    res = client.post(
        "/api/campaigns",
        json={
            "name": "Curse of Ravenloft",
            "description": "Gothic horror in the mists.",
            "system_profile": "dnd5e",
            "default_tone": {
                "tags": ["serious", "grim"],
                "vibe_note": "Candlelit dread with dry gallows humor.",
            },
        },
    )
    assert res.status_code == 201
    body = res.json()
    assert body["slug"] == "curse-of-ravenloft"
    assert body["system_profile"] == "dnd5e"
    assert body["default_tone"] == {
        "tags": ["serious", "grim"],
        "vibe_note": "Candlelit dread with dry gallows humor.",
    }
    assert body["synthesis_agents"] == {
        "session_synthesis": "lorekeeper",
        "hook_synthesis": "tavern-bard",
        "quest_thread_builder": "guildmaster",
    }
    assert body["initial_session_slug"] == "session-0"

    campaign_md = (workspace_dir / "curse-of-ravenloft" / "campaign.md").read_text(encoding="utf-8")
    assert "Candlelit dread with dry gallows humor." in campaign_md
    assert "lorekeeper" in campaign_md

    get_res = client.get("/api/campaigns/curse-of-ravenloft")
    assert get_res.status_code == 200
    assert get_res.json()["default_tone"] == body["default_tone"]
    assert get_res.json()["synthesis_agents"] == body["synthesis_agents"]

    list_res = client.get("/api/campaigns")
    assert list_res.status_code == 200
    assert list_res.json()[0]["default_tone"] == body["default_tone"]
    assert list_res.json()[0]["synthesis_agents"] == body["synthesis_agents"]

    sessions_res = client.get("/api/campaigns/curse-of-ravenloft/sessions")
    assert sessions_res.status_code == 200
    sessions = sessions_res.json()
    assert len(sessions) == 1
    assert sessions[0]["slug"] == "session-0"
    assert sessions[0]["title"] == "Session 0"
    assert sessions[0]["session_number"] == 0
    assert (workspace_dir / "curse-of-ravenloft" / "sessions" / "session-0.md").is_file()


def test_update_campaign_tone_and_agents_preserves_hand_edited_markdown(
    client: TestClient, workspace_dir: Path
) -> None:
    client.post(
        "/api/campaigns",
        json={"name": "Ashen Vale", "description": "Initial desc.", "system_profile": "dnd5e"},
    )

    campaign_md_path = workspace_dir / "ashen-vale" / "campaign.md"
    raw = campaign_md_path.read_text(encoding="utf-8")
    raw = raw.replace("created_at:", "custom_table_rule: gritty-rest\ncreated_at:", 1)
    raw = raw + "\n## House Rules\n\nNo flanking.\n"
    campaign_md_path.write_text(raw, encoding="utf-8")

    patch_res = client.patch(
        "/api/campaigns/ashen-vale",
        json={
            "default_tone": {
                "tags": ["funny", "outlandish"],
                "vibe_note": "Monty Python meets dungeon crawl.",
            },
            "synthesis_agents": {
                "session_synthesis": "tavern-bard",
                "hook_synthesis": "lorekeeper",
            },
        },
    )
    assert patch_res.status_code == 200
    updated = patch_res.json()
    assert updated["default_tone"] == {
        "tags": ["funny", "outlandish"],
        "vibe_note": "Monty Python meets dungeon crawl.",
    }
    assert updated["synthesis_agents"] == {
        "session_synthesis": "tavern-bard",
        "hook_synthesis": "lorekeeper",
        "quest_thread_builder": "guildmaster",
    }

    updated_md = campaign_md_path.read_text(encoding="utf-8")
    assert "custom_table_rule: gritty-rest" in updated_md
    assert "## House Rules" in updated_md
    assert "No flanking." in updated_md

    bad_agent = client.patch(
        "/api/campaigns/ashen-vale",
        json={"synthesis_agents": {"session_synthesis": "nonexistent-agent"}},
    )
    assert bad_agent.status_code == 400

    missing = client.patch(
        "/api/campaigns/does-not-exist",
        json={"default_tone": {"tags": ["serious"], "vibe_note": ""}},
    )
    assert missing.status_code == 404


def test_session_tone_override_round_trip_and_clear(
    client: TestClient, workspace_dir: Path
) -> None:
    client.post("/api/campaigns", json={"name": "Tone Test", "system_profile": "dnd5e"})

    create_res = client.post(
        "/api/campaigns/tone-test/sessions",
        json={
            "title": "The Carnival Heist",
            "session_number": 1,
            "tone_override": {
                "tags": ["funny", "whimsical"],
                "vibe_note": "Lighthearted caper.",
            },
        },
    )
    assert create_res.status_code == 201
    created = create_res.json()
    assert created["tone_override"] == {
        "tags": ["funny", "whimsical"],
        "vibe_note": "Lighthearted caper.",
    }

    session_md_path = workspace_dir / "tone-test" / "sessions" / f"{created['slug']}.md"
    raw = session_md_path.read_text(encoding="utf-8")
    assert "Lighthearted caper." in raw

    list_res = client.get("/api/campaigns/tone-test/sessions")
    by_slug = {s["slug"]: s for s in list_res.json()}
    assert by_slug[created["slug"]]["tone_override"] == created["tone_override"]
    assert by_slug["session-0"]["tone_override"] is None

    session_md_path.write_text(raw + "\n## Custom Props\n\n- Juggling pins\n", encoding="utf-8")
    clear_res = client.put(
        f"/api/campaigns/tone-test/sessions/{created['slug']}",
        json={
            "title": "The Carnival Heist",
            "session_number": 1,
            "tone_override": None,
        },
    )
    assert clear_res.status_code == 200
    assert clear_res.json()["tone_override"] is None

    updated_raw = session_md_path.read_text(encoding="utf-8")
    assert "tone_override" not in updated_raw
    assert "## Custom Props" in updated_raw
    assert "- Juggling pins" in updated_raw
