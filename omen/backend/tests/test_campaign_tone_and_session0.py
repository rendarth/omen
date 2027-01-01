from pathlib import Path

from fastapi.testclient import TestClient

from omen.main import create_app


def _make_client(tmp_path: Path) -> TestClient:
    return TestClient(create_app(workspace_dir=tmp_path))


def test_create_campaign_persists_tone_seeds_agents_and_creates_session_0(tmp_path: Path) -> None:
    client = _make_client(tmp_path)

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

    # Persisted on disk in campaign.md
    campaign_md = (tmp_path / "curse-of-ravenloft" / "campaign.md").read_text(encoding="utf-8")
    assert "Candlelit dread with dry gallows humor." in campaign_md
    assert "lorekeeper" in campaign_md

    # GET /api/campaigns/{slug} and GET /api/campaigns return persisted tone and agents
    get_res = client.get("/api/campaigns/curse-of-ravenloft")
    assert get_res.status_code == 200
    assert get_res.json()["default_tone"] == body["default_tone"]
    assert get_res.json()["synthesis_agents"] == body["synthesis_agents"]

    list_res = client.get("/api/campaigns")
    assert list_res.status_code == 200
    assert list_res.json()[0]["default_tone"] == body["default_tone"]
    assert list_res.json()[0]["synthesis_agents"] == body["synthesis_agents"]

    # Session 0 is auto-created and listable
    sessions_res = client.get("/api/campaigns/curse-of-ravenloft/sessions")
    assert sessions_res.status_code == 200
    sessions = sessions_res.json()
    assert len(sessions) == 1
    assert sessions[0]["slug"] == "session-0"
    assert sessions[0]["title"] == "Session 0"
    assert sessions[0]["session_number"] == 0
    assert (tmp_path / "curse-of-ravenloft" / "sessions" / "session-0.md").is_file()


def test_update_campaign_tone_and_agents_preserves_hand_edited_markdown(tmp_path: Path) -> None:
    client = _make_client(tmp_path)
    client.post(
        "/api/campaigns",
        json={"name": "Ashen Vale", "description": "Initial desc.", "system_profile": "dnd5e"},
    )

    # Hand-edit campaign.md with a custom frontmatter key and extra body section (ADR-0001)
    campaign_md_path = tmp_path / "ashen-vale" / "campaign.md"
    raw = campaign_md_path.read_text(encoding="utf-8")
    raw = raw.replace("created_at:", "custom_table_rule: gritty-rest\ncreated_at:", 1)
    raw = raw + "\n## House Rules\n\nNo flanking.\n"
    campaign_md_path.write_text(raw, encoding="utf-8")

    # Update default_tone and synthesis_agents via PATCH /api/campaigns/{slug}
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

    # Verify hand-edited frontmatter key and custom body section are preserved
    updated_md = campaign_md_path.read_text(encoding="utf-8")
    assert "custom_table_rule: gritty-rest" in updated_md
    assert "## House Rules" in updated_md
    assert "No flanking." in updated_md

    # Reject unknown synthesis agent ID with 400
    bad_agent = client.patch(
        "/api/campaigns/ashen-vale",
        json={"synthesis_agents": {"session_synthesis": "nonexistent-agent"}},
    )
    assert bad_agent.status_code == 400

    # Reject unknown campaign with 404
    missing = client.patch(
        "/api/campaigns/does-not-exist",
        json={"default_tone": {"tags": ["serious"], "vibe_note": ""}},
    )
    assert missing.status_code == 404


def test_session_tone_override_round_trip_and_clear(tmp_path: Path) -> None:
    client = _make_client(tmp_path)
    client.post("/api/campaigns", json={"name": "Tone Test", "system_profile": "dnd5e"})

    # Create a session with tone_override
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

    # Verify persisted on disk and in list_sessions summary
    session_md_path = tmp_path / "tone-test" / "sessions" / f"{created['slug']}.md"
    raw = session_md_path.read_text(encoding="utf-8")
    assert "Lighthearted caper." in raw

    list_res = client.get("/api/campaigns/tone-test/sessions")
    by_slug = {s["slug"]: s for s in list_res.json()}
    assert by_slug[created["slug"]]["tone_override"] == created["tone_override"]
    assert by_slug["session-0"]["tone_override"] is None

    # Hand-edit the session file with custom section, then clear tone_override via PUT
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


class _RecordingLLM:
    def __init__(self) -> None:
        self.calls: list[dict[str, object]] = []

    def complete(
        self,
        model: str,
        messages: list[object],
        *,
        api_base: str | None = None,
    ) -> str:
        self.calls.append({"model": model, "messages": messages, "api_base": api_base})
        return "Synthesized draft."


def test_synthesis_inherits_campaign_tone_and_agents_and_respects_session_override(
    tmp_path: Path,
) -> None:
    fake_llm = _RecordingLLM()
    client = TestClient(create_app(workspace_dir=tmp_path, llm_provider=fake_llm))  # type: ignore[arg-type]

    # Create campaign with custom default_tone and custom session_synthesis agent
    client.post(
        "/api/campaigns",
        json={
            "name": "Misty Peaks",
            "system_profile": "dnd5e",
            "default_tone": {
                "tags": ["noir", "grim"],
                "vibe_note": "Rain-slicked cobblestones.",
            },
            "synthesis_agents": {
                "session_synthesis": "tavern-bard",
            },
        },
    )

    # 1. Synthesize Session 0 (no tone_override) -> inherits Campaign default_tone & tavern-bard
    res_inherited = client.post(
        "/api/campaigns/misty-peaks/sessions/session-0/synthesize",
        json={"target": "prep"},
    )
    assert res_inherited.status_code == 200
    assert res_inherited.json()["agent_id"] == "tavern-bard"
    system_prompt_1 = str(fake_llm.calls[-1]["messages"][0]["content"])  # type: ignore[index]
    assert "Rain-slicked cobblestones." in system_prompt_1
    assert "noir" in system_prompt_1

    # 2. Create Session 1 with tone_override -> overrides Campaign default_tone
    s1 = client.post(
        "/api/campaigns/misty-peaks/sessions",
        json={
            "title": "Festival Day",
            "session_number": 1,
            "tone_override": {
                "tags": ["funny"],
                "vibe_note": "Slapstick pie-eating contest.",
            },
        },
    ).json()
    res_override = client.post(
        f"/api/campaigns/misty-peaks/sessions/{s1['slug']}/synthesize",
        json={"target": "prep", "agent_id": "lorekeeper"},
    )
    assert res_override.status_code == 200
    assert res_override.json()["agent_id"] == "lorekeeper"
    system_prompt_2 = str(fake_llm.calls[-1]["messages"][0]["content"])  # type: ignore[index]
    assert "Slapstick pie-eating contest." in system_prompt_2
    assert "Rain-slicked cobblestones." not in system_prompt_2
