"""Tests for NPC Difficulty Logic API & Markdown persistence (Slice 7, US 31-33)."""

from pathlib import Path

from fastapi.testclient import TestClient


def _create_campaign(client: TestClient, system_profile: str = "dnd-5e") -> str:
    resp = client.post(
        "/api/campaigns",
        json={
            "name": "Social Intrigue",
            "system_profile": system_profile,
            "description": "Courtly politics.",
        },
    )
    assert resp.status_code == 201
    return resp.json()["slug"]


def test_difficulty_preview_computes_stats_and_posture_from_profile(client: TestClient) -> None:
    slug = _create_campaign(client, system_profile="dnd-5e")

    resp = client.post(
        f"/api/campaigns/{slug}/npcs/difficulty-preview",
        json={"disposition": "hostile", "resistance": "high"},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["disposition"] == "hostile"
    assert data["resistance"] == "high"
    assert isinstance(data["social_stats"], dict)
    assert len(data["social_stats"]) >= 1
    assert data["dc"] is not None
    assert data["roleplay_posture"].strip() != ""


def test_difficulty_preview_preserves_manual_overrides(client: TestClient) -> None:
    slug = _create_campaign(client, system_profile="dnd-5e")

    base = client.post(
        f"/api/campaigns/{slug}/npcs/difficulty-preview",
        json={"disposition": "neutral", "resistance": "moderate"},
    ).json()
    first_stat_key = next(iter(base["social_stats"]))

    overridden = client.post(
        f"/api/campaigns/{slug}/npcs/difficulty-preview",
        json={
            "disposition": "neutral",
            "resistance": "moderate",
            "social_stats": {first_stat_key: 25, "willpower": 18},
        },
    )
    assert overridden.status_code == 200
    data = overridden.json()
    assert data["social_stats"][first_stat_key] == 25
    assert data["social_stats"]["willpower"] == 18


def test_create_npc_auto_computes_difficulty_and_round_trips_markdown(
    client: TestClient,
) -> None:
    slug = _create_campaign(client, system_profile="dnd-5e")

    create_resp = client.post(
        f"/api/campaigns/{slug}/npcs",
        json={
            "name": "Lord Vane",
            "role": "Magistrate",
            "disposition": "hostile",
            "resistance": "high",
            "public_knowledge": "Presides over the harbor court.",
        },
    )
    assert create_resp.status_code == 201
    created = create_resp.json()
    assert created["disposition"] == "hostile"
    assert created["resistance"] == "high"
    assert len(created["social_stats"]) >= 1
    assert created["roleplay_posture"].strip() != ""

    get_resp = client.get(f"/api/campaigns/{slug}/npcs/{created['slug']}")
    assert get_resp.status_code == 200
    fetched = get_resp.json()
    assert fetched["disposition"] == "hostile"
    assert fetched["resistance"] == "high"
    assert fetched["social_stats"] == created["social_stats"]
    assert fetched["roleplay_posture"] == created["roleplay_posture"]


def test_update_npc_preserves_manual_stat_overrides(client: TestClient) -> None:
    slug = _create_campaign(client, system_profile="dnd-5e")

    created = client.post(
        f"/api/campaigns/{slug}/npcs",
        json={
            "name": "Captain Mire",
            "role": "Guard Captain",
            "disposition": "neutral",
            "resistance": "moderate",
        },
    ).json()
    stat_key = next(iter(created["social_stats"]))

    updated = client.put(
        f"/api/campaigns/{slug}/npcs/{created['slug']}",
        json={
            "name": "Captain Mire",
            "role": "Guard Captain",
            "disposition": "hostile",
            "resistance": "high",
            "social_stats": {stat_key: 22, "insight": 17},
        },
    )
    assert updated.status_code == 200
    data = updated.json()
    assert data["disposition"] == "hostile"
    assert data["resistance"] == "high"
    assert data["social_stats"][stat_key] == 22
    assert data["social_stats"]["insight"] == 17
    assert data["roleplay_posture"].strip() != ""


def test_npc_difficulty_preview_unknown_campaign_returns_404(client: TestClient) -> None:
    resp = client.post(
        "/api/campaigns/missing-campaign/npcs/difficulty-preview",
        json={"disposition": "neutral", "resistance": "moderate"},
    )
    assert resp.status_code == 404


def test_npc_difficulty_preview_invalid_payload_returns_422(client: TestClient) -> None:
    slug = _create_campaign(client, system_profile="dnd-5e")
    resp = client.post(
        f"/api/campaigns/{slug}/npcs/difficulty-preview",
        json={"disposition": "not-a-valid-disposition"},
    )
    assert resp.status_code == 422


def test_update_npc_difficulty_preserves_hand_edited_markdown(
    client: TestClient, workspace_dir: Path
) -> None:
    slug = _create_campaign(client, system_profile="dnd-5e")
    npc_dir = workspace_dir / slug / "npcs"
    npc_dir.mkdir(parents=True, exist_ok=True)
    npc_path = npc_dir / "lady-corvus.md"
    npc_path.write_text(
        "---\n"
        "type: npc\n"
        "name: Lady Corvus\n"
        "role: Spymaster\n"
        "disposition: neutral\n"
        "resistance: moderate\n"
        "custom_faction: Velvet Court\n"
        "---\n\n"
        "# Lady Corvus\n\n"
        "Hand-edited preamble describing her silver raven brooch.\n\n"
        "## Public Knowledge\n\n"
        "Known patron of the opera house.\n\n"
        "## Secret Contacts\n\n"
        "Meets informants behind the bell tower at midnight.\n",
        encoding="utf-8",
    )

    resp = client.put(
        f"/api/campaigns/{slug}/npcs/lady-corvus",
        json={
            "name": "Lady Corvus",
            "role": "Spymaster",
            "disposition": "hostile",
            "resistance": "high",
            "social_stats": {"persuasion": 21, "insight": 18},
            "roleplay_posture": "Cold, guarded, and quick to end the conversation.",
            "public_knowledge": "Known patron of the opera house.",
        },
    )
    assert resp.status_code == 200, resp.text
    updated_raw = npc_path.read_text(encoding="utf-8")
    assert "custom_faction: Velvet Court" in updated_raw
    assert "Hand-edited preamble describing her silver raven brooch." in updated_raw
    assert "## Secret Contacts" in updated_raw
    assert "Meets informants behind the bell tower at midnight." in updated_raw
    assert "disposition: hostile" in updated_raw
    assert "resistance: high" in updated_raw
