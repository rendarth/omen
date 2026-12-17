from pathlib import Path

from fastapi.testclient import TestClient


def _create_campaign(client: TestClient, name: str = "Ironwood", profile: str = "dnd-5e") -> str:
    resp = client.post(
        "/api/campaigns",
        json={"name": name, "system_profile": profile},
    )
    assert resp.status_code == 201
    return resp.json()["slug"]


def test_pc_crud_and_markdown_round_trip(client: TestClient, workspace_dir: Path) -> None:
    campaign_slug = _create_campaign(client)

    # List starts empty
    assert client.get(f"/api/campaigns/{campaign_slug}/pcs").json() == []

    # Create PC
    create_resp = client.post(
        f"/api/campaigns/{campaign_slug}/pcs",
        json={
            "name": "Seren Vale",
            "active": True,
            "level": 3,
            "hp_current": 24,
            "hp_max": 28,
            "stats": {"str": 10, "dex": 16, "ac": 15},
            "resources": {"spell_slots_1": 4, "gold": 35},
            "statuses": ["Blessed", "Poisoned"],
            "inventory": "- Rapier\n- Thieves' Tools",
            "notes": "Scout for the Ironwood Watch.",
            "dm_only_notes": "Secretly owes a debt to the guild.",
        },
    )
    assert create_resp.status_code == 201
    created = create_resp.json()
    assert created["slug"] == "seren-vale"
    assert created["name"] == "Seren Vale"
    assert created["active"] is True
    assert created["level"] == 3
    assert created["hp_current"] == 24
    assert created["hp_max"] == 28
    assert created["stats"] == {"str": 10, "dex": 16, "ac": 15}
    assert created["resources"] == {"spell_slots_1": 4, "gold": 35}
    assert created["statuses"] == ["Blessed", "Poisoned"]
    assert created["inventory"] == "- Rapier\n- Thieves' Tools"
    assert created["notes"] == "Scout for the Ironwood Watch."
    assert created["dm_only_notes"] == "Secretly owes a debt to the guild."

    # Persisted as Markdown with YAML frontmatter in pcs/<slug>.md
    pc_file = workspace_dir / campaign_slug / "pcs" / "seren-vale.md"
    assert pc_file.is_file()
    raw_md = pc_file.read_text(encoding="utf-8")
    assert "hp_current: 24" in raw_md
    assert ":::dm-only" in raw_md

    # Get by slug
    get_resp = client.get(f"/api/campaigns/{campaign_slug}/pcs/seren-vale")
    assert get_resp.status_code == 200
    assert get_resp.json()["stats"] == {"str": 10, "dex": 16, "ac": 15}

    # Update HP, statuses, and active flag
    update_resp = client.put(
        f"/api/campaigns/{campaign_slug}/pcs/seren-vale",
        json={
            "name": "Seren Vale",
            "active": False,
            "level": 4,
            "hp_current": 19,
            "hp_max": 34,
            "stats": {"str": 10, "dex": 18, "ac": 16, "legacy_omen": 2},
            "resources": {"spell_slots_1": 3, "gold": 50},
            "statuses": ["Exhausted"],
            "inventory": "- Rapier\n- Cloak of Elvenkind",
            "notes": "Promoted to Captain.",
            "dm_only_notes": "Debt paid.",
        },
    )
    assert update_resp.status_code == 200
    updated = update_resp.json()
    assert updated["active"] is False
    assert updated["level"] == 4
    assert updated["hp_current"] == 19
    assert updated["hp_max"] == 34
    assert updated["stats"]["legacy_omen"] == 2
    assert updated["statuses"] == ["Exhausted"]

    # Delete
    del_resp = client.delete(f"/api/campaigns/{campaign_slug}/pcs/seren-vale")
    assert del_resp.status_code == 204
    assert not pc_file.exists()
    assert client.get(f"/api/campaigns/{campaign_slug}/pcs/seren-vale").status_code == 404


def test_pc_active_only_filtering_and_profile_switch_preserves_stats(
    client: TestClient,
) -> None:
    campaign_slug = _create_campaign(client, name="Ashfall", profile="dnd-5e")

    client.post(
        f"/api/campaigns/{campaign_slug}/pcs",
        json={
            "name": "Bram",
            "active": True,
            "level": 5,
            "hp_current": 42,
            "hp_max": 42,
            "stats": {"str": 18, "con": 16},
        },
    )
    client.post(
        f"/api/campaigns/{campaign_slug}/pcs",
        json={
            "name": "Lyra",
            "active": False,
            "level": 5,
            "hp_current": 30,
            "hp_max": 30,
            "stats": {"int": 18},
        },
    )

    all_pcs = client.get(f"/api/campaigns/{campaign_slug}/pcs").json()
    assert [pc["slug"] for pc in all_pcs] == ["bram", "lyra"]

    active_pcs = client.get(f"/api/campaigns/{campaign_slug}/pcs?active_only=true").json()
    assert [pc["slug"] for pc in active_pcs] == ["bram"]

    # Switch campaign system profile and verify PC stats remain readable and intact
    switch_resp = client.patch(
        f"/api/campaigns/{campaign_slug}/system-profile",
        json={"system_profile": "mork-borg", "confirmed": True},
    )
    assert switch_resp.status_code == 200

    bram = client.get(f"/api/campaigns/{campaign_slug}/pcs/bram").json()
    assert bram["stats"] == {"str": 18, "con": 16}


def test_pcs_routes_unknown_campaign_and_entity_return_404(client: TestClient) -> None:
    assert client.get("/api/campaigns/missing/pcs").status_code == 404
    assert client.post("/api/campaigns/missing/pcs", json={"name": "Aria"}).status_code == 404

    created = client.post(
        "/api/campaigns",
        json={"name": "PC 404 Camp", "system_profile": "dnd5e"},
    )
    slug = created.json()["slug"]
    assert client.get(f"/api/campaigns/{slug}/pcs/no-such-pc").status_code == 404
    assert (
        client.put(
            f"/api/campaigns/{slug}/pcs/no-such-pc",
            json={"name": "Aria"},
        ).status_code
        == 404
    )
    assert client.delete(f"/api/campaigns/{slug}/pcs/no-such-pc").status_code == 404


def test_pcs_routes_invalid_payload_return_422(client: TestClient) -> None:
    created = client.post(
        "/api/campaigns",
        json={"name": "PC 422 Camp", "system_profile": "dnd5e"},
    )
    slug = created.json()["slug"]
    assert client.post(f"/api/campaigns/{slug}/pcs", json={"name": "   "}).status_code == 422
    assert (
        client.post(
            f"/api/campaigns/{slug}/pcs",
            json={"name": "Aria", "hp_max": -5},
        ).status_code
        == 422
    )


def test_update_pc_preserves_hand_edited_markdown(client: TestClient, workspace_dir: Path) -> None:
    campaign_slug = _create_campaign(client, name="Hand Edited PC Camp")
    pc_dir = workspace_dir / campaign_slug / "pcs"
    pc_dir.mkdir(parents=True, exist_ok=True)
    pc_path = pc_dir / "lyra-vane.md"
    pc_path.write_text(
        "---\n"
        "type: pc\n"
        "name: Lyra Vane\n"
        "player_name: Sam\n"
        "level: 3\n"
        "hp_current: 24\n"
        "hp_max: 24\n"
        "active: true\n"
        "custom_background: Guild Artisan\n"
        "---\n\n"
        "# Lyra Vane\n\n"
        "A hand-written preamble about Lyra's scarred lute.\n\n"
        "## Inventory\n\n"
        "- Silver Lute\n\n"
        "## Personal Goals\n\n"
        "Reclaim the stolen ledger from Highbridge.\n",
        encoding="utf-8",
    )

    resp = client.put(
        f"/api/campaigns/{campaign_slug}/pcs/lyra-vane",
        json={
            "name": "Lyra Vane",
            "player_name": "Sam",
            "level": 4,
            "hp_current": 30,
            "hp_max": 30,
            "inventory": "- Silver Lute\n- Lockpicks",
            "notes": "Leveled up after the vault heist.",
        },
    )
    assert resp.status_code == 200, resp.text
    updated_raw = pc_path.read_text(encoding="utf-8")
    assert "custom_background: Guild Artisan" in updated_raw
    assert "A hand-written preamble about Lyra's scarred lute." in updated_raw
    assert "## Personal Goals" in updated_raw
    assert "Reclaim the stolen ledger from Highbridge." in updated_raw
