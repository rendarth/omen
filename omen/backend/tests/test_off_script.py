"""Tests for off-script divergence detection during Recap Synthesis and Next-Session Generation."""

from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from omen.main import create_app
from tests.fakes import FakeLLMProvider


def _setup_campaign_with_rail(tmp_path: Path) -> tuple[TestClient, FakeLLMProvider]:
    fake_llm = FakeLLMProvider(tokens=["Draft synthesis output."])
    app = create_app(workspace_dir=tmp_path / "workspace", llm_provider=fake_llm)
    client = TestClient(app)
    client.post(
        "/api/campaigns",
        json={"name": "Ironlands", "system_profile": "dnd5e", "summary": "Test"},
    )
    client.post(
        "/api/campaigns/ironlands/adventure-rail",
        json={
            "title": "Sunless Citadel Rail",
            "rail_state": "on-rail",
            "beats": [
                {"title": "Enter the Citadel", "status": "in_progress", "section_reference": "ch1"},
                {"title": "Confront Belak", "status": "pending", "section_reference": "ch2"},
            ],
            "section_references": ["ch1", "ch2"],
        },
    )
    return client, fake_llm


def test_recap_synthesis_flags_off_script_and_includes_check_in_prompt(tmp_path: Path) -> None:
    client, fake_llm = _setup_campaign_with_rail(tmp_path)
    created = client.post(
        "/api/campaigns/ironlands/sessions",
        json={
            "title": "Session 1",
            "session_number": 1,
            "play_log": "The party ignored the hook and sailed to a pirate island instead.",
            "recap": "Everyone opened a tavern on the coast.",
        },
    ).json()

    resp = client.post(
        f"/api/campaigns/ironlands/sessions/{created['slug']}/synthesize",
        json={"target": "recap"},
    )
    assert resp.status_code == 200
    body = resp.json()
    detection = body["off_script_detection"]
    assert detection is not None
    assert detection["off_script"] is True
    assert "Enter the Citadel" in detection["diverged_beats"]

    # Verify the prompt sent to the LLM includes the Adventure Rail and off-script check
    assert len(fake_llm.calls) == 1
    prompt_text = "\n".join(m["content"] for m in fake_llm.calls[0].messages)
    assert "Sunless Citadel Rail" in prompt_text
    assert "Off-Script Check" in prompt_text


def test_next_session_generation_detects_on_rail_vs_off_script(tmp_path: Path) -> None:
    client, _fake_llm = _setup_campaign_with_rail(tmp_path)

    # On-rail session
    on_rail = client.post(
        "/api/campaigns/ironlands/sessions",
        json={
            "title": "Session 1",
            "session_number": 1,
            "play_log": "The party descended into the Citadel and fought kobolds.",
            "recap": "They reached the lower level of the Citadel.",
        },
    ).json()
    gen_on = client.post(
        "/api/campaigns/ironlands/sessions/generate-next-session",
        json={"previous_session_slug": on_rail["slug"]},
    )
    assert gen_on.status_code == 201
    assert gen_on.json()["off_script_detection"]["off_script"] is False

    # Off-script session
    off_rail = client.post(
        "/api/campaigns/ironlands/sessions",
        json={
            "title": "Session 3",
            "session_number": 3,
            "play_log": "The party hijacked an airship and flew to the astral sea.",
            "recap": "They started a smuggling ring.",
        },
    ).json()
    gen_off = client.post(
        "/api/campaigns/ironlands/sessions/generate-next-session",
        json={"previous_session_slug": off_rail["slug"]},
    )
    assert gen_off.status_code == 201
    assert gen_off.json()["off_script_detection"]["off_script"] is True


def test_off_script_check_confirm_tangent_and_override_on_rail(tmp_path: Path) -> None:
    client, _fake_llm = _setup_campaign_with_rail(tmp_path)
    session = client.post(
        "/api/campaigns/ironlands/sessions",
        json={
            "title": "Session 1",
            "session_number": 1,
            "play_log": "The party abandoned the quest and sailed to a pirate island.",
            "recap": "They opened a smuggling tavern.",
        },
    ).json()

    # Pre-check endpoint flags off-script without mutating rail state
    check = client.post(f"/api/campaigns/ironlands/sessions/{session['slug']}/off-script-check")
    assert check.status_code == 200
    assert check.json()["off_script"] is True
    assert client.get("/api/campaigns/ironlands/adventure-rail").json()["rail_state"] == "on-rail"

    # Override to stay on-rail keeps rail state on-rail and clears off_script flag
    overridden = client.post(
        "/api/campaigns/ironlands/sessions/generate-next-session",
        json={"previous_session_slug": session["slug"], "tangent_mode": "override_on_rail"},
    )
    assert overridden.status_code == 201
    assert overridden.json()["off_script_detection"]["off_script"] is False
    assert client.get("/api/campaigns/ironlands/adventure-rail").json()["rail_state"] == "on-rail"

    # Confirm tangent switches rail state to tangent and preserves pre-tangent snapshot
    confirmed = client.post(
        "/api/campaigns/ironlands/sessions/generate-next-session",
        json={"previous_session_slug": session["slug"], "tangent_mode": "confirm_tangent"},
    )
    assert confirmed.status_code == 201
    rail_after = client.get("/api/campaigns/ironlands/adventure-rail").json()
    assert rail_after["rail_state"] == "tangent"
    assert rail_after["pre_tangent_snapshot"] is not None
    assert rail_after["pre_tangent_snapshot"]["title"] == "Sunless Citadel Rail"


def test_confirmed_tangent_prompt_requests_tie_back_hooks_for_paused_beats(tmp_path: Path) -> None:
    client, fake_llm = _setup_campaign_with_rail(tmp_path)
    session = client.post(
        "/api/campaigns/ironlands/sessions",
        json={
            "title": "Session 1",
            "session_number": 1,
            "play_log": "The party abandoned the dungeon and joined a pirate crew.",
            "recap": "They set sail for the Corsair Isles.",
        },
    ).json()

    resp = client.post(
        "/api/campaigns/ironlands/sessions/generate-next-session",
        json={"previous_session_slug": session["slug"], "tangent_mode": "confirm_tangent"},
    )
    assert resp.status_code == 201
    prompt_text = "\n".join(m["content"] for m in fake_llm.calls[-1].messages)
    assert "Tie-Back Hooks" in prompt_text
    assert "1-3 optional" in prompt_text
    assert "Enter the Citadel" in prompt_text
    assert "Tangent Prep" in prompt_text
    assert "forward-looking" in prompt_text


def test_tangent_sessions_create_and_update_tangent_plot_thread_and_quest(tmp_path: Path) -> None:
    client, _fake_llm = _setup_campaign_with_rail(tmp_path)
    s1 = client.post(
        "/api/campaigns/ironlands/sessions",
        json={
            "title": "Session 1",
            "session_number": 1,
            "play_log": "The party abandoned the dungeon and joined a pirate crew.",
            "recap": "They set sail for the Corsair Isles.",
        },
    ).json()

    # First tangent session creates a tangent Plot Thread and Quest
    r1 = client.post(
        "/api/campaigns/ironlands/sessions/generate-next-session",
        json={"previous_session_slug": s1["slug"], "tangent_mode": "confirm_tangent"},
    )
    assert r1.status_code == 201
    threads = client.get("/api/campaigns/ironlands/plot-threads").json()
    quests = client.get("/api/campaigns/ironlands/quests").json()
    assert len(threads) == 1
    assert threads[0]["title"].startswith("Tangent:")
    assert len(quests) == 1
    assert quests[0]["title"].startswith("Tangent:")

    # Continued off-script play updates the existing tangent Plot Thread and Quest
    s3 = client.post(
        "/api/campaigns/ironlands/sessions",
        json={
            "title": "Session 3",
            "session_number": 3,
            "play_log": "They raided a merchant fleet in the Corsair Isles.",
            "recap": "Captured the Governor's brigantine.",
        },
    ).json()
    r2 = client.post(
        "/api/campaigns/ironlands/sessions/generate-next-session",
        json={"previous_session_slug": s3["slug"]},
    )
    assert r2.status_code == 201
    threads_after = client.get("/api/campaigns/ironlands/plot-threads").json()
    quests_after = client.get("/api/campaigns/ironlands/quests").json()
    assert len(threads_after) == 1
    assert len(quests_after) == 1
    thread_detail = client.get(
        f"/api/campaigns/ironlands/plot-threads/{threads_after[0]['slug']}"
    ).json()
    assert "Corsair Isles" in thread_detail["what_happened"]
    assert "Governor's brigantine" in thread_detail["what_happened"]
    quest_detail = client.get(f"/api/campaigns/ironlands/quests/{quests_after[0]['slug']}").json()
    assert "Governor's brigantine" in quest_detail["objective"]
