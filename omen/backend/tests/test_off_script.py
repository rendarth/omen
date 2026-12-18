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
