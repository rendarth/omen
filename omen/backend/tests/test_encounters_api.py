"""API seam tests for Encounter Generator & Combatant Tracker (US 24-30)."""

from __future__ import annotations

import json
from pathlib import Path

from fastapi.testclient import TestClient

from omen.main import create_app
from tests.fakes import FakeLLMProvider


def _create_campaign(
    client: TestClient, name: str = "Sunless Citadel", profile: str = "dnd5e"
) -> str:
    res = client.post("/api/campaigns", json={"name": name})
    assert res.status_code == 201, res.text
    slug = res.json()["slug"]
    if profile != "generic":
        sw = client.patch(
            f"/api/campaigns/{slug}/system-profile",
            json={"system_profile": profile, "confirmed": True},
        )
        assert sw.status_code == 200, sw.text
    return slug


def _create_pc(
    client: TestClient, slug: str, name: str, level: int = 1, active: bool = True
) -> str:
    res = client.post(
        f"/api/campaigns/{slug}/pcs",
        json={
            "name": name,
            "active": active,
            "hp_current": 12,
            "hp_max": 12,
            "stats": {"level": level},
        },
    )
    assert res.status_code == 201, res.text
    return res.json()["slug"]


def test_encounter_crud_and_markdown_persistence(tmp_path: Path) -> None:
    app = create_app(workspace_dir=tmp_path)
    client = TestClient(app)
    slug = _create_campaign(client)

    # Create a session to attach the encounter to
    sess_res = client.post(
        f"/api/campaigns/{slug}/sessions",
        json={"title": "Session 1: Goblin Ambush"},
    )
    assert sess_res.status_code == 201
    session_slug = sess_res.json()["slug"]

    # Create encounter
    create_payload = {
        "name": "Roadside Ambush",
        "difficulty": "medium",
        "session_slug": session_slug,
        "theme": "goblin",
        "budget_target": 100.0,
        "budget_used": 100.0,
        "party_summary": "2 active PCs (total level 2)",
        "combatants": [
            {
                "instance_id": "goblin-1",
                "template_slug": "goblin",
                "label": "Goblin #1",
                "role": "skirmisher",
                "threat_value": 50.0,
                "hp_current": 7,
                "hp_max": 7,
                "defense": 15,
                "attacks": ["Scimitar +4 (1d6+2)"],
                "statuses": [],
                "initiative": 14,
                "stats": {"str": 8},
                "notes": "Hiding behind a cart",
            },
            {
                "instance_id": "goblin-2",
                "template_slug": "goblin",
                "label": "Goblin #2",
                "role": "skirmisher",
                "threat_value": 50.0,
                "hp_current": 7,
                "hp_max": 7,
                "defense": 15,
                "attacks": ["Shortbow +4 (1d6+2)"],
                "statuses": ["hidden"],
                "initiative": 18,
                "stats": {"str": 8},
                "notes": "",
            },
        ],
        "notes": "Ambush at the broken bridge.",
    }
    res = client.post(f"/api/campaigns/{slug}/encounters", json=create_payload)
    assert res.status_code == 201, res.text
    created = res.json()
    enc_slug = created["slug"]
    assert created["name"] == "Roadside Ambush"
    assert created["session_slug"] == session_slug
    assert len(created["combatants"]) == 2

    # Verify Markdown file on disk has dm-only visibility
    md_path = tmp_path / slug / "encounters" / f"{enc_slug}.md"
    assert md_path.exists()
    raw_md = md_path.read_text(encoding="utf-8")
    assert "visibility: dm-only" in raw_md

    # List encounters (all and filtered by session_slug)
    list_res = client.get(f"/api/campaigns/{slug}/encounters")
    assert list_res.status_code == 200
    assert len(list_res.json()) == 1
    assert list_res.json()[0]["combatant_count"] == 2

    filtered_res = client.get(
        f"/api/campaigns/{slug}/encounters", params={"session_slug": session_slug}
    )
    assert filtered_res.status_code == 200
    assert len(filtered_res.json()) == 1

    # Update combatant HP, statuses, initiative, and add a reinforcement
    update_payload = {
        **create_payload,
        "combatants": [
            {
                **create_payload["combatants"][0],
                "hp_current": 3,
                "statuses": ["poisoned", "prone"],
                "initiative": 12,
            },
            create_payload["combatants"][1],
            {
                "instance_id": "goblin-3",
                "template_slug": "goblin",
                "label": "Goblin #3",
                "role": "skirmisher",
                "threat_value": 50.0,
                "hp_current": 7,
                "hp_max": 7,
                "statuses": [],
                "initiative": 9,
                "stats": {},
                "notes": "Reinforcement",
            },
        ],
    }
    put_res = client.put(f"/api/campaigns/{slug}/encounters/{enc_slug}", json=update_payload)
    assert put_res.status_code == 200, put_res.text
    updated = put_res.json()
    assert len(updated["combatants"]) == 3
    assert updated["combatants"][0]["hp_current"] == 3
    assert updated["combatants"][0]["statuses"] == ["poisoned", "prone"]
    assert updated["combatants"][0]["initiative"] == 12

    # Get encounter
    get_res = client.get(f"/api/campaigns/{slug}/encounters/{enc_slug}")
    assert get_res.status_code == 200
    assert get_res.json()["combatants"][2]["label"] == "Goblin #3"

    # Delete encounter
    del_res = client.delete(f"/api/campaigns/{slug}/encounters/{enc_slug}")
    assert del_res.status_code == 204
    assert not md_path.exists()
    assert client.get(f"/api/campaigns/{slug}/encounters/{enc_slug}").status_code == 404


def test_generate_encounter_uses_active_pcs_and_profile_balance(tmp_path: Path) -> None:
    # Deterministic RNG always picks index 0
    app = create_app(workspace_dir=tmp_path, dice_rng=lambda sides: 1)
    client = TestClient(app)
    slug = _create_campaign(client, profile="dnd5e")

    # 2 active level-2 PCs (level_sum = 4) + 1 inactive level-10 PC (must be ignored)
    _create_pc(client, slug, "Bryn", level=2, active=True)
    _create_pc(client, slug, "Kael", level=2, active=True)
    _create_pc(client, slug, "Retired Hero", level=10, active=False)

    # dnd5e medium multiplier is 50.0 per party level -> 4 * 50.0 = 200.0 XP budget
    res = client.post(
        f"/api/campaigns/{slug}/encounters/generate",
        json={"difficulty": "medium", "theme": "goblin"},
    )
    assert res.status_code == 200, res.text
    data = res.json()
    assert data["active_pc_count"] == 2
    assert data["budget_target"] == 200.0
    assert data["budget_used"] <= 200.0
    assert data["budget_used"] > 0
    assert data["used_ai_fallback"] is False
    assert len(data["combatants"]) >= 1
    # Numbered labels e.g. "Goblin #1", "Goblin #2"
    assert data["combatants"][0]["label"].endswith("#1")
    assert data["combatants"][0]["hp_current"] == data["combatants"][0]["hp_max"]


def test_generate_encounter_ai_fallback_when_theme_missing(tmp_path: Path) -> None:
    ai_monster = {
        "name": "Clockwork Hound",
        "role": "construct",
        "threat_value": 100.0,
        "max_hp": 22,
        "defense": 14,
        "attacks": ["Brass Jaws +4 (1d8+2)"],
        "stats": {"str": 14, "dex": 12},
        "notes": "Winds down when reduced to 0 HP.",
    }
    fake_llm = FakeLLMProvider(tokens=[json.dumps(ai_monster)])
    app = create_app(
        workspace_dir=tmp_path,
        llm_provider=fake_llm,
        dice_rng=lambda sides: 1,
    )
    client = TestClient(app)
    slug = _create_campaign(client, profile="dnd5e")
    _create_pc(client, slug, "Bryn", level=2, active=True)

    res = client.post(
        f"/api/campaigns/{slug}/encounters/generate",
        json={
            "difficulty": "medium",
            "theme": "clockwork",
            "allow_ai_fallback": True,
        },
    )
    assert res.status_code == 200, res.text
    data = res.json()
    assert data["used_ai_fallback"] is True
    assert len(data["combatants"]) >= 1
    assert data["combatants"][0]["label"] == "Clockwork Hound #1"
    assert data["combatants"][0]["hp_max"] == 22


def test_update_encounter_preserves_hand_edited_markdown(tmp_path: Path) -> None:
    app = create_app(workspace_dir=tmp_path)
    client = TestClient(app)
    slug = _create_campaign(client, profile="dnd5e")

    create_resp = client.post(
        f"/api/campaigns/{slug}/encounters",
        json={
            "name": "Bridge Ambush",
            "difficulty": "medium",
            "notes": "Initial notes.",
            "combatants": [],
        },
    )
    assert create_resp.status_code == 201
    enc_slug = create_resp.json()["slug"]
    md_path = tmp_path / slug / "encounters" / f"{enc_slug}.md"

    hand_edited = (
        "---\n"
        f"id: {enc_slug}\n"
        "name: Bridge Ambush\n"
        "difficulty: medium\n"
        "visibility: dm-only\n"
        "budget_target: 0.0\n"
        "budget_used: 0.0\n"
        "terrain: flooded stone bridge\n"
        "combatants: []\n"
        "---\n\n"
        "# Bridge Ambush\n\n"
        "Rain lashes the parapet.\n\n"
        "## Notes\n\n"
        "Initial notes.\n\n"
        "## Tactics\n\n"
        "Archers fire from the northern tower.\n"
    )
    md_path.write_text(hand_edited, encoding="utf-8")

    update_resp = client.put(
        f"/api/campaigns/{slug}/encounters/{enc_slug}",
        json={
            "name": "Bridge Ambush",
            "difficulty": "hard",
            "notes": "Updated notes.",
            "combatants": [],
        },
    )
    assert update_resp.status_code == 200
    updated_raw = md_path.read_text(encoding="utf-8")
    assert "terrain: flooded stone bridge" in updated_raw
    assert "Rain lashes the parapet." in updated_raw
    assert "## Tactics" in updated_raw
    assert "Archers fire from the northern tower." in updated_raw


def test_encounters_reject_traversal_slugs(tmp_path: Path) -> None:
    import pytest

    from omen.bestiary import BestiaryStore
    from omen.campaigns import CampaignStore
    from omen.encounters import EncounterNotFoundError, EncounterStore, EncounterWrite
    from omen.entities import EntityStore
    from omen.system_profiles import SystemProfileRegistry

    app = create_app(workspace_dir=tmp_path)
    client = TestClient(app)
    slug = _create_campaign(client, profile="dnd5e")

    campaigns = CampaignStore(tmp_path)
    profiles = SystemProfileRegistry()
    store = EncounterStore(
        campaigns,
        EntityStore(campaigns),
        profiles,
        BestiaryStore(campaigns, profiles),
    )
    payload = EncounterWrite(name="Bad")
    for bad_slug in ("../escape", "sub/dir", "bad\\slug"):
        with pytest.raises(EncounterNotFoundError):
            store.get_encounter(slug, bad_slug)
        with pytest.raises(EncounterNotFoundError):
            store.update_encounter(slug, bad_slug, payload)
        with pytest.raises(EncounterNotFoundError):
            store.delete_encounter(slug, bad_slug)


def test_encounters_routes_invalid_payload_return_422(tmp_path: Path) -> None:
    app = create_app(workspace_dir=tmp_path)
    client = TestClient(app)
    slug = _create_campaign(client, profile="dnd5e")

    assert (
        client.post(
            f"/api/campaigns/{slug}/encounters",
            json={"name": "   "},
        ).status_code
        == 422
    )
    assert (
        client.put(
            f"/api/campaigns/{slug}/encounters/bridge-ambush",
            json={"name": "   "},
        ).status_code
        == 422
    )
    assert (
        client.post(
            f"/api/campaigns/{slug}/encounters/generate",
            json={"difficulty": ["invalid-type"]},
        ).status_code
        == 422
    )
