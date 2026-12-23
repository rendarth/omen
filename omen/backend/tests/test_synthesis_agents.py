from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from omen.main import create_app
from omen.models import SynthesisAgent, ToneConfig
from omen.system_profiles import (
    SynthesisAgentNotFoundError,
    SystemProfileRegistry,
    resolve_effective_tone,
    resolve_synthesis_agent,
)
from tests.fakes import FakeLLMProvider


def _make_app_with_fake_llm(tmp_path: Path) -> tuple[TestClient, FakeLLMProvider]:
    fake_llm = FakeLLMProvider(tokens=["# Draft\nGenerated synthesis."])
    app = create_app(
        workspace_dir=tmp_path / "workspace",
        llm_provider=fake_llm,
    )
    return TestClient(app), fake_llm


def test_session_synthesis_uses_profile_default_agent_and_tone(tmp_path: Path) -> None:
    client, fake_llm = _make_app_with_fake_llm(tmp_path)
    client.post("/api/campaigns", json={"name": "Sword Coast", "description": "Classic fantasy."})
    client.patch(
        "/api/campaigns/sword-coast/system-profile",
        json={"system_profile": "dnd5e", "confirmed": True},
    )
    session_resp = client.post(
        "/api/campaigns/sword-coast/sessions",
        json={"title": "Session 1", "prep": "Meet at the Yawning Portal."},
    )
    session_slug = session_resp.json()["slug"]

    resp = client.post(
        f"/api/campaigns/sword-coast/sessions/{session_slug}/synthesize",
        json={"target": "recap"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["agent_id"] == "lorekeeper"
    assert len(fake_llm.calls) == 1
    system_msg = fake_llm.calls[0].messages[0]["content"]
    assert "Lorekeeper" in system_msg
    assert "Heroic, evocative, and mythic high fantasy." in system_msg


def test_session_synthesis_applies_per_run_agent_and_tone_override(tmp_path: Path) -> None:
    client, fake_llm = _make_app_with_fake_llm(tmp_path)
    client.post("/api/campaigns", json={"name": "Sword Coast", "description": "Classic fantasy."})
    client.patch(
        "/api/campaigns/sword-coast/system-profile",
        json={"system_profile": "dnd5e", "confirmed": True},
    )
    session_resp = client.post(
        "/api/campaigns/sword-coast/sessions",
        json={"title": "Session 1", "prep": "Tavern brawl."},
    )
    session_slug = session_resp.json()["slug"]

    resp = client.post(
        f"/api/campaigns/sword-coast/sessions/{session_slug}/synthesize",
        json={
            "target": "prep",
            "agent_id": "tavern-bard",
            "tone_override": {
                "tags": ["funny", "outlandish"],
                "vibe_note": "Monty Python meets heist",
            },
        },
    )
    assert resp.status_code == 200
    assert resp.json()["agent_id"] == "tavern-bard"
    system_msg = fake_llm.calls[0].messages[0]["content"]
    assert "Tavern Bard" in system_msg
    assert "Heroic, evocative, and mythic high fantasy." in system_msg
    assert "funny" in system_msg
    assert "outlandish" in system_msg
    assert "Monty Python meets heist" in system_msg


def test_session_synthesis_rejects_unknown_agent_override(tmp_path: Path) -> None:
    client, _ = _make_app_with_fake_llm(tmp_path)
    client.post("/api/campaigns", json={"name": "Ashen Vale", "description": "Grim world."})
    session_slug = client.post(
        "/api/campaigns/ashen-vale/sessions",
        json={"title": "Session 1"},
    ).json()["slug"]

    resp = client.post(
        f"/api/campaigns/ashen-vale/sessions/{session_slug}/synthesize",
        json={"target": "recap", "agent_id": "does-not-exist"},
    )
    assert resp.status_code == 400


def test_synthesis_applies_agent_model_override_at_llm_boundary(tmp_path: Path) -> None:
    registry = SystemProfileRegistry()
    base_profile = registry.get("generic")
    custom_agent = SynthesisAgent(
        id="fast-chronicler",
        name="Fast Chronicler",
        description="Uses a dedicated model override.",
        prompt_style="Keep notes ultra-concise.",
        model_override="openai/gpt-4o-mini",
    )
    custom_profile = base_profile.model_copy(
        update={
            "synthesis_agents": [*base_profile.synthesis_agents, custom_agent],
            "default_synthesis_agents": {
                **base_profile.default_synthesis_agents,
                "session_synthesis": "fast-chronicler",
            },
        }
    )
    fake_llm = FakeLLMProvider(tokens=["Concise recap."])
    app = create_app(
        workspace_dir=tmp_path / "workspace",
        llm_provider=fake_llm,
        profile_registry=SystemProfileRegistry([custom_profile]),
    )
    client = TestClient(app)
    client.post("/api/campaigns", json={"name": "Quick Run", "description": "Test."})
    session_slug = client.post(
        "/api/campaigns/quick-run/sessions",
        json={"title": "Session 1"},
    ).json()["slug"]

    resp = client.post(
        f"/api/campaigns/quick-run/sessions/{session_slug}/synthesize",
        json={"target": "recap"},
    )
    assert resp.status_code == 200
    assert resp.json()["model"] == "openai/gpt-4o-mini"
    assert fake_llm.calls[0].model == "openai/gpt-4o-mini"


def test_resolve_synthesis_agent_precedence() -> None:
    profile = SystemProfileRegistry().get("dnd5e")

    # 1. Profile default when neither override nor campaign default is set
    default_agent = resolve_synthesis_agent(profile, "session_synthesis")
    assert default_agent is not None
    assert default_agent.id == "lorekeeper"

    # 2. Campaign default beats profile default
    campaign_agent = resolve_synthesis_agent(
        profile,
        "session_synthesis",
        campaign_defaults={"session_synthesis": "guildmaster"},
    )
    assert campaign_agent is not None
    assert campaign_agent.id == "guildmaster"

    # 3. Per-run override beats campaign default
    override_agent = resolve_synthesis_agent(
        profile,
        "session_synthesis",
        agent_override="tavern-bard",
        campaign_defaults={"session_synthesis": "guildmaster"},
    )
    assert override_agent is not None
    assert override_agent.id == "tavern-bard"

    # 4. Stale campaign default (e.g. after switching profiles) falls back to profile default
    fallback_agent = resolve_synthesis_agent(
        profile,
        "session_synthesis",
        campaign_defaults={"session_synthesis": "herald-of-doom"},
    )
    assert fallback_agent is not None
    assert fallback_agent.id == "lorekeeper"

    # 5. Unknown explicit per-run override fails closed
    with pytest.raises(SynthesisAgentNotFoundError):
        resolve_synthesis_agent(profile, "session_synthesis", agent_override="unknown")


def test_resolve_effective_tone_layering_and_precedence() -> None:
    profile = SystemProfileRegistry().get("mork-borg")

    # Baseline only
    assert resolve_effective_tone(profile) == profile.tone

    # Campaign tone layers on top of baseline
    campaign_tone = ToneConfig(tags=["grimdark", "absurd"], vibe_note="Gallows humor")
    resolved_campaign = resolve_effective_tone(profile, campaign_tone=campaign_tone)
    assert profile.tone in resolved_campaign
    assert "grimdark" in resolved_campaign
    assert "absurd" in resolved_campaign
    assert "Gallows humor" in resolved_campaign

    # Session tone overrides campaign tone while keeping baseline
    session_tone = ToneConfig(tags=["tense"], vibe_note="Claustrophobic dungeon crawl")
    resolved_session = resolve_effective_tone(
        profile,
        campaign_tone=campaign_tone,
        session_tone=session_tone,
    )
    assert profile.tone in resolved_session
    assert "tense" in resolved_session
    assert "Claustrophobic dungeon crawl" in resolved_session
    assert "Gallows humor" not in resolved_session


def test_synthesis_inherits_campaign_tone_and_agents_and_respects_session_override(
    tmp_path: Path,
) -> None:
    client, fake_llm = _make_app_with_fake_llm(tmp_path)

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
    system_prompt_1 = fake_llm.calls[-1].messages[0]["content"]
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
    system_prompt_2 = fake_llm.calls[-1].messages[0]["content"]
    assert "Slapstick pie-eating contest." in system_prompt_2
    assert "Rain-slicked cobblestones." not in system_prompt_2
