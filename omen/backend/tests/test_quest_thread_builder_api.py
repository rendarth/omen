"""Tests for the AI Quest & Plot Thread Builder API (Issue #68, Slice 5)."""

import json
from pathlib import Path

from fastapi.testclient import TestClient

from omen.main import create_app
from tests.fakes import FakeLLMProvider


def _make_client(tmp_path: Path, response_text: str) -> tuple[TestClient, FakeLLMProvider]:
    fake_llm = FakeLLMProvider(tokens=[response_text])
    app = create_app(workspace_dir=tmp_path / "workspace", llm_provider=fake_llm)
    return TestClient(app), fake_llm


def test_builder_generates_new_quest_draft_without_persisting(tmp_path: Path) -> None:
    draft_json = json.dumps(
        {
            "title": "Recover the Sunstone",
            "status": "active",
            "visibility": "public",
            "objective": "Infiltrate the Sunken Vault and retrieve the Sunstone.",
            "quest_giver": "Archivist Meren",
            "stakes_rewards": "500 gp and safe passage through the Citadel.",
            "dm_only_notes": "The Sunstone is cracked and leaks necrotic energy.",
        }
    )
    client, fake_llm = _make_client(tmp_path, draft_json)

    camp = client.post(
        "/api/campaigns",
        json={"name": "Ashen Crown", "system_profile": "dnd5e"},
    )
    assert camp.status_code == 201
    slug = camp.json()["slug"]

    res = client.post(
        f"/api/campaigns/{slug}/synthesis/builder",
        json={
            "entity_kind": "quest",
            "milestone_goal": "Recover the Sunstone before the solstice",
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["entity_kind"] == "quest"
    assert body["plot_thread_draft"] is None
    assert body["quest_draft"] == {
        "title": "Recover the Sunstone",
        "status": "active",
        "visibility": "public",
        "objective": "Infiltrate the Sunken Vault and retrieve the Sunstone.",
        "quest_giver": "Archivist Meren",
        "stakes_rewards": "500 gp and safe passage through the Citadel.",
        "dm_only_notes": "The Sunstone is cracked and leaks necrotic energy.",
    }
    assert body["agent_id"] == "guildmaster"
    assert body["model"]

    # Prompt includes milestone_goal
    assert len(fake_llm.calls) == 1
    user_msg = fake_llm.calls[0].messages[-1]["content"]
    assert "Recover the Sunstone before the solstice" in user_msg

    # Disk untouched: no quest created
    quests = client.get(f"/api/campaigns/{slug}/quests")
    assert quests.status_code == 200
    assert quests.json() == []


def test_builder_generates_new_plot_thread_draft_from_fenced_json(tmp_path: Path) -> None:
    fenced_json = (
        "```json\n"
        + json.dumps(
            {
                "title": "The Hollow Crown Conspiracy",
                "status": "active",
                "visibility": "dm-only",
                "what_happened": "The council sealed the eastern gate after the envoy vanished.",
                "active_tensions": "The Iron Guild blames the Archivist.",
                "what_might_happen": "A coup erupts during the solstice feast.",
                "dm_only_notes": "The envoy is alive and working for the Guild.",
            }
        )
        + "\n```"
    )
    client, _fake_llm = _make_client(tmp_path, fenced_json)

    camp = client.post("/api/campaigns", json={"name": "Ashen Crown", "system_profile": "dnd5e"})
    slug = camp.json()["slug"]

    res = client.post(
        f"/api/campaigns/{slug}/synthesis/builder",
        json={"entity_kind": "plot_thread", "milestone_goal": "Introduce a political conspiracy"},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["entity_kind"] == "plot_thread"
    assert body["quest_draft"] is None
    assert body["plot_thread_draft"] == {
        "title": "The Hollow Crown Conspiracy",
        "status": "active",
        "visibility": "dm-only",
        "what_happened": "The council sealed the eastern gate after the envoy vanished.",
        "active_tensions": "The Iron Guild blames the Archivist.",
        "what_might_happen": "A coup erupts during the solstice feast.",
        "dm_only_notes": "The envoy is alive and working for the Guild.",
    }
    assert body["agent_id"] == "guildmaster"

    # Disk untouched: no plot thread created
    threads = client.get(f"/api/campaigns/{slug}/plot-threads")
    assert threads.status_code == 200
    assert threads.json() == []


def test_builder_updates_existing_quest_without_modifying_disk(tmp_path: Path) -> None:
    updated_json = json.dumps(
        {
            "title": "Recover the Sunstone (Revised)",
            "status": "active",
            "visibility": "public",
            "objective": "Escort Archivist Meren into the Sunken Vault.",
            "quest_giver": "Archivist Meren",
            "stakes_rewards": "1000 gp and a royal charter.",
            "dm_only_notes": "Meren plans to shatter the stone.",
        }
    )
    client, fake_llm = _make_client(tmp_path, updated_json)

    camp = client.post("/api/campaigns", json={"name": "Ashen Crown", "system_profile": "dnd5e"})
    slug = camp.json()["slug"]

    created = client.post(
        f"/api/campaigns/{slug}/quests",
        json={
            "title": "Recover the Sunstone",
            "objective": "Find the Sunken Vault.",
            "quest_giver": "Archivist Meren",
            "dm_only_notes": "Original secret.",
        },
    )
    assert created.status_code == 201
    quest_slug = created.json()["slug"]

    res = client.post(
        f"/api/campaigns/{slug}/synthesis/builder",
        json={
            "entity_kind": "quest",
            "entity_slug": quest_slug,
            "milestone_goal": "Raise the stakes after the party met Meren",
        },
    )
    assert res.status_code == 200
    assert res.json()["quest_draft"]["title"] == "Recover the Sunstone (Revised)"

    # Existing quest context included in prompt
    user_msg = fake_llm.calls[0].messages[-1]["content"]
    assert "Find the Sunken Vault." in user_msg
    assert "Original secret." in user_msg

    # Disk untouched: original quest unchanged
    persisted = client.get(f"/api/campaigns/{slug}/quests/{quest_slug}")
    assert persisted.status_code == 200
    assert persisted.json()["title"] == "Recover the Sunstone"
    assert persisted.json()["objective"] == "Find the Sunken Vault."


def test_builder_updates_existing_plot_thread_without_modifying_disk(tmp_path: Path) -> None:
    updated_json = json.dumps(
        {
            "title": "The Hollow Crown (Escalated)",
            "status": "active",
            "visibility": "public",
            "what_happened": "The envoy was spotted at the docks.",
            "active_tensions": "Open street brawls between Guild and Watch.",
            "what_might_happen": "Martial law declared.",
            "dm_only_notes": "The captain of the Watch is compromised.",
        }
    )
    client, fake_llm = _make_client(tmp_path, updated_json)

    camp = client.post("/api/campaigns", json={"name": "Ashen Crown", "system_profile": "dnd5e"})
    slug = camp.json()["slug"]

    created = client.post(
        f"/api/campaigns/{slug}/plot-threads",
        json={
            "title": "The Hollow Crown",
            "what_happened": "The envoy vanished.",
            "active_tensions": "Rumors swirl in the market.",
        },
    )
    assert created.status_code == 201
    thread_slug = created.json()["slug"]

    res = client.post(
        f"/api/campaigns/{slug}/synthesis/builder",
        json={
            "entity_kind": "plot_thread",
            "entity_slug": thread_slug,
            "milestone_goal": "Escalate tensions after Session 1",
        },
    )
    assert res.status_code == 200
    assert res.json()["plot_thread_draft"]["title"] == "The Hollow Crown (Escalated)"

    user_msg = fake_llm.calls[0].messages[-1]["content"]
    assert "The envoy vanished." in user_msg
    assert "Rumors swirl in the market." in user_msg

    persisted = client.get(f"/api/campaigns/{slug}/plot-threads/{thread_slug}")
    assert persisted.status_code == 200
    assert persisted.json()["title"] == "The Hollow Crown"


def test_builder_includes_selected_sessions_and_resolves_tone_and_agent(tmp_path: Path) -> None:
    draft_json = json.dumps({"title": "Follow the Smugglers"})
    client, fake_llm = _make_client(tmp_path, draft_json)

    camp = client.post(
        "/api/campaigns",
        json={
            "name": "Ashen Crown",
            "system_profile": "dnd5e",
            "default_tone": {"tags": ["heroic-fantasy"]},
            "synthesis_agents": {"quest_thread_builder": "guildmaster"},
        },
    )
    slug = camp.json()["slug"]

    sess = client.post(
        f"/api/campaigns/{slug}/sessions",
        json={
            "title": "Session 1: Dockside",
            "recap": "The party caught a smuggler carrying a brass sigil.",
            "dm_only_notes": "The sigil belongs to the Crimson Ledger.",
        },
    )
    assert sess.status_code == 201
    session_slug = sess.json()["slug"]

    res = client.post(
        f"/api/campaigns/{slug}/synthesis/builder",
        json={
            "entity_kind": "quest",
            "session_slugs": [session_slug],
            "milestone_goal": "Turn the brass sigil clue into a quest",
            "tone_override": {"tags": ["grimdark"], "vibe_note": "rain-soaked noir"},
            "agent_id": "lorekeeper",
        },
    )
    assert res.status_code == 200
    assert res.json()["agent_id"] == "lorekeeper"

    system_msg = fake_llm.calls[0].messages[0]["content"]
    user_msg = fake_llm.calls[0].messages[-1]["content"]
    assert "Lorekeeper" in system_msg
    assert "rain-soaked noir" in system_msg
    assert "brass sigil" in user_msg
    assert "Crimson Ledger" in user_msg
    assert "Turn the brass sigil clue into a quest" in user_msg


def test_builder_error_handling_for_missing_entities_unknown_agent_and_bad_json(
    tmp_path: Path,
) -> None:
    client, _fake_llm = _make_client(tmp_path, "not valid json")

    camp = client.post("/api/campaigns", json={"name": "Ashen Crown", "system_profile": "dnd5e"})
    slug = camp.json()["slug"]

    # Missing quest entity_slug -> 404
    res_missing_quest = client.post(
        f"/api/campaigns/{slug}/synthesis/builder",
        json={"entity_kind": "quest", "entity_slug": "does-not-exist"},
    )
    assert res_missing_quest.status_code == 404

    # Missing plot_thread entity_slug -> 404
    res_missing_thread = client.post(
        f"/api/campaigns/{slug}/synthesis/builder",
        json={"entity_kind": "plot_thread", "entity_slug": "does-not-exist"},
    )
    assert res_missing_thread.status_code == 404

    # Missing session_slug -> 404
    res_missing_session = client.post(
        f"/api/campaigns/{slug}/synthesis/builder",
        json={"entity_kind": "quest", "session_slugs": ["no-such-session"]},
    )
    assert res_missing_session.status_code == 404

    # Unknown agent_id -> 400
    res_unknown_agent = client.post(
        f"/api/campaigns/{slug}/synthesis/builder",
        json={"entity_kind": "quest", "agent_id": "nonexistent-agent"},
    )
    assert res_unknown_agent.status_code == 400

    # Invalid JSON from LLM -> 502
    res_bad_json = client.post(
        f"/api/campaigns/{slug}/synthesis/builder",
        json={"entity_kind": "quest"},
    )
    assert res_bad_json.status_code == 502
