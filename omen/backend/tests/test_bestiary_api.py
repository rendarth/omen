from pathlib import Path

from fastapi.testclient import TestClient

from omen.main import create_app


def _make_client(tmp_path: Path) -> TestClient:
    app = create_app(workspace_dir=tmp_path)
    return TestClient(app)


def _create_campaign(client: TestClient, name: str = "Shadowmarch", profile: str = "dnd5e") -> str:
    resp = client.post(
        "/api/campaigns",
        json={"name": name, "description": "Test campaign"},
    )
    assert resp.status_code == 201
    slug = resp.json()["slug"]
    if profile != "generic":
        switch = client.patch(
            f"/api/campaigns/{slug}/system-profile",
            json={"system_profile": profile, "confirmed": True},
        )
        assert switch.status_code == 200
    return slug


def test_list_bestiary_returns_system_profile_base_entries(tmp_path: Path) -> None:
    client = _make_client(tmp_path)
    slug = _create_campaign(client, profile="dnd5e")

    resp = client.get(f"/api/campaigns/{slug}/bestiary")
    assert resp.status_code == 200
    entries = resp.json()
    assert len(entries) >= 2
    goblin = next(e for e in entries if e["slug"] == "goblin")
    assert goblin["name"] == "Goblin"
    assert goblin["source"] == "system_profile"
    assert goblin["max_hp"] == 7
    assert goblin["threat_value"] == 50.0


def test_create_edit_and_delete_homebrew_bestiary_entry(tmp_path: Path) -> None:
    client = _make_client(tmp_path)
    slug = _create_campaign(client, profile="dnd5e")

    create_resp = client.post(
        f"/api/campaigns/{slug}/bestiary",
        json={
            "name": "Ash Stalker",
            "role": "Ambusher",
            "threat_value": 200.0,
            "max_hp": 24,
            "hp_dice": "4d8+6",
            "defense": 14,
            "attacks": ["Cinder Claw (+5, 1d8+3)"],
            "stats": {"cr": "1", "str": 14, "dex": 16},
            "tags": ["fire", "stealth"],
            "notes": "Hunts near volcanic vents.",
        },
    )
    assert create_resp.status_code == 201
    created = create_resp.json()
    assert created["slug"] == "ash-stalker"
    assert created["source"] == "campaign"
    assert created["tags"] == ["fire", "stealth"]

    # Persisted as Markdown in bestiary/<slug>.md
    md_path = tmp_path / slug / "bestiary" / "ash-stalker.md"
    assert md_path.exists()

    # Get single entry
    get_resp = client.get(f"/api/campaigns/{slug}/bestiary/ash-stalker")
    assert get_resp.status_code == 200
    assert get_resp.json()["name"] == "Ash Stalker"

    # Update entry
    update_resp = client.put(
        f"/api/campaigns/{slug}/bestiary/ash-stalker",
        json={
            "name": "Elder Ash Stalker",
            "role": "Boss",
            "threat_value": 450.0,
            "max_hp": 45,
            "defense": 15,
            "attacks": ["Cinder Claw (+6, 2d6+3)"],
            "tags": ["fire", "boss"],
            "notes": "Breathes choking soot.",
        },
    )
    assert update_resp.status_code == 200
    assert update_resp.json()["name"] == "Elder Ash Stalker"
    assert update_resp.json()["max_hp"] == 45
    assert update_resp.json()["source"] == "campaign"

    # Delete entry
    del_resp = client.delete(f"/api/campaigns/{slug}/bestiary/ash-stalker")
    assert del_resp.status_code == 204
    assert not md_path.exists()
    assert client.get(f"/api/campaigns/{slug}/bestiary/ash-stalker").status_code == 404


def test_override_system_profile_entry_and_revert_on_delete(tmp_path: Path) -> None:
    client = _make_client(tmp_path)
    slug = _create_campaign(client, profile="dnd5e")

    # Override the base "goblin" entry via PUT
    override_resp = client.put(
        f"/api/campaigns/{slug}/bestiary/goblin",
        json={
            "name": "Frost Goblin",
            "role": "Skirmisher",
            "threat_value": 100.0,
            "max_hp": 12,
            "defense": 15,
            "attacks": ["Ice Dagger (+4, 1d4+2)"],
            "tags": ["cold", "goblinoid"],
            "notes": "Adapted to the glacial wastes.",
        },
    )
    assert override_resp.status_code == 200
    overridden = override_resp.json()
    assert overridden["slug"] == "goblin"
    assert overridden["name"] == "Frost Goblin"
    assert overridden["source"] == "override"
    assert overridden["max_hp"] == 12

    # List reflects the override once (not duplicated)
    entries = client.get(f"/api/campaigns/{slug}/bestiary").json()
    goblins = [e for e in entries if e["slug"] == "goblin"]
    assert len(goblins) == 1
    assert goblins[0]["name"] == "Frost Goblin"
    assert goblins[0]["source"] == "override"

    # Deleting the override reverts to the System Profile base entry
    del_resp = client.delete(f"/api/campaigns/{slug}/bestiary/goblin")
    assert del_resp.status_code == 204

    reverted = client.get(f"/api/campaigns/{slug}/bestiary/goblin").json()
    assert reverted["name"] == "Goblin"
    assert reverted["source"] == "system_profile"
    assert reverted["max_hp"] == 7


def test_search_and_filter_bestiary(tmp_path: Path) -> None:
    client = _make_client(tmp_path)
    slug = _create_campaign(client, profile="dnd5e")

    client.post(
        f"/api/campaigns/{slug}/bestiary",
        json={
            "name": "Bog Lurker",
            "role": "Brute",
            "threat_value": 300.0,
            "max_hp": 32,
            "tags": ["swamp", "ambush"],
            "notes": "Drags prey beneath the peat.",
        },
    )

    # Search by notes/name
    q_resp = client.get(f"/api/campaigns/{slug}/bestiary", params={"q": "peat"})
    assert [e["slug"] for e in q_resp.json()] == ["bog-lurker"]

    # Filter by tag
    tag_resp = client.get(f"/api/campaigns/{slug}/bestiary", params={"tag": "swamp"})
    assert [e["slug"] for e in tag_resp.json()] == ["bog-lurker"]

    # Filter by source
    src_resp = client.get(f"/api/campaigns/{slug}/bestiary", params={"source": "campaign"})
    assert [e["slug"] for e in src_resp.json()] == ["bog-lurker"]

    # Filter by threat range
    threat_resp = client.get(
        f"/api/campaigns/{slug}/bestiary",
        params={"min_threat": 250, "max_threat": 350},
    )
    assert [e["slug"] for e in threat_resp.json()] == ["bog-lurker"]


def test_draft_bestiary_entry_uses_rulebooks_and_llm(tmp_path: Path) -> None:
    import json

    from tests.fakes import FakeLLMProvider

    draft_json = json.dumps(
        {
            "name": "Mire Drake",
            "role": "Artillery",
            "threat_value": 700.0,
            "max_hp": 42,
            "hp_dice": "6d10+9",
            "defense": 16,
            "attacks": ["Acid Spit (+6, 3d6 acid)"],
            "stats": {"cr": "3", "str": 16, "dex": 12},
            "tags": ["dragon", "swamp"],
            "notes": "Lurks in sunken ruins and ambushes with acid.",
        }
    )
    fake_llm = FakeLLMProvider(tokens=[draft_json])
    app = create_app(workspace_dir=tmp_path, llm_provider=fake_llm)
    client = TestClient(app)
    slug = _create_campaign(client, profile="dnd5e")

    # Upload a small sourcebook excerpt and attach it to dnd5e
    upload = client.post(
        "/api/sourcebooks",
        files={
            "file": (
                "swamp-monsters.txt",
                b"Mire Drake: AC 16, HP 42, breathes caustic acid in a 30ft line.",
                "text/plain",
            )
        },
    )
    assert upload.status_code == 201
    book_id = upload.json()["id"]
    attach = client.post(f"/api/system-profiles/dnd5e/sourcebooks/{book_id}")
    assert attach.status_code == 200

    resp = client.post(
        f"/api/campaigns/{slug}/bestiary/draft",
        json={"prompt": "Mire Drake", "use_rulebooks": True},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["draft"]["name"] == "Mire Drake"
    assert body["draft"]["max_hp"] == 42
    assert body["draft"]["defense"] == 16
    assert "swamp-monsters.txt" in body["rulebook_citations"]
    assert len(fake_llm.calls) == 1
    prompt_text = "\n".join(m["content"] for m in fake_llm.calls[0].messages)
    assert "Mire Drake" in prompt_text
    assert "caustic acid" in prompt_text


def test_bestiary_stat_blocks_never_leak_into_npc_dialogue(tmp_path: Path) -> None:
    from tests.fakes import FakeLLMProvider

    fake_llm = FakeLLMProvider(tokens=["Stay back from the marsh."])
    app = create_app(workspace_dir=tmp_path, llm_provider=fake_llm)
    client = TestClient(app)
    slug = _create_campaign(client, profile="dnd5e")

    # Create a homebrew Bestiary entry with a secret phrase
    client.post(
        f"/api/campaigns/{slug}/bestiary",
        json={
            "name": "Crypt Wraith",
            "role": "Controller",
            "threat_value": 500.0,
            "max_hp": 35,
            "notes": "SECRET_BESTIARY_WEAKNESS_999: Vulnerable to silver bells.",
        },
    )

    # Create a public NPC
    npc_resp = client.post(
        f"/api/campaigns/{slug}/npcs",
        json={
            "name": "Warden Hal",
            "role": "Gatekeeper",
            "visibility": "public",
            "public_knowledge": "Watches the northern gate.",
        },
    )
    assert npc_resp.status_code == 201
    npc_slug = npc_resp.json()["slug"]

    # Stream NPC dialogue
    turn_resp = client.post(
        f"/api/campaigns/{slug}/npcs/{npc_slug}/dialogue",
        json={"prompt": "What monsters are in the crypt?"},
    )
    assert turn_resp.status_code == 200
    assert len(fake_llm.calls) == 1
    all_prompt_text = "\n".join(m["content"] for m in fake_llm.calls[0].messages)
    assert "SECRET_BESTIARY_WEAKNESS_999" not in all_prompt_text
    assert "Crypt Wraith" not in all_prompt_text


def test_update_bestiary_preserves_hand_edited_markdown(tmp_path: Path) -> None:
    app = create_app(workspace_dir=tmp_path)
    client = TestClient(app)
    slug = _create_campaign(client, profile="dnd5e")

    create_resp = client.post(
        f"/api/campaigns/{slug}/bestiary",
        json={
            "name": "Bog Stalker",
            "role": "Skirmisher",
            "threat_value": 200.0,
            "max_hp": 18,
            "attacks": ["Claw +4 (1d6+2)"],
            "notes": "Hunts in mist.",
        },
    )
    assert create_resp.status_code == 201
    entry_slug = create_resp.json()["slug"]
    md_path = tmp_path / slug / "bestiary" / f"{entry_slug}.md"

    hand_edited = (
        "---\n"
        f"id: {entry_slug}\n"
        "name: Bog Stalker\n"
        "role: Skirmisher\n"
        "threat_value: 200.0\n"
        "max_hp: 18\n"
        "visibility: dm-only\n"
        "custom_source: Swamp Compendium p.14\n"
        "---\n\n"
        "# Bog Stalker\n\n"
        "Hand-written preamble lore.\n\n"
        "## Attacks\n\n"
        "- Claw +4 (1d6+2)\n\n"
        "## Notes\n\n"
        "Hunts in mist.\n\n"
        "## Habitat\n\n"
        "Sunken peat bogs.\n"
    )
    md_path.write_text(hand_edited, encoding="utf-8")

    update_resp = client.put(
        f"/api/campaigns/{slug}/bestiary/{entry_slug}",
        json={
            "name": "Bog Stalker",
            "role": "Skirmisher",
            "threat_value": 250.0,
            "max_hp": 24,
            "attacks": ["Claw +5 (1d6+3)"],
            "notes": "Updated notes.",
        },
    )
    assert update_resp.status_code == 200
    updated_raw = md_path.read_text(encoding="utf-8")
    assert "custom_source: Swamp Compendium p.14" in updated_raw
    assert "Hand-written preamble lore." in updated_raw
    assert "## Habitat" in updated_raw
    assert "Sunken peat bogs." in updated_raw


def test_bestiary_rejects_traversal_slugs(tmp_path: Path) -> None:
    import pytest

    from omen.bestiary import BestiaryNotFoundError, BestiaryStore
    from omen.campaigns import CampaignStore
    from omen.models import BestiaryEntryWrite
    from omen.system_profiles import SystemProfileRegistry

    app = create_app(workspace_dir=tmp_path)
    client = TestClient(app)
    slug = _create_campaign(client, profile="dnd5e")

    store = BestiaryStore(CampaignStore(tmp_path), SystemProfileRegistry())
    payload = BestiaryEntryWrite(name="Bad", role="Minion", threat_value=1.0, max_hp=5)
    for bad_slug in ("../escape", "sub/dir", "bad\\slug"):
        with pytest.raises(BestiaryNotFoundError):
            store.update_entry(slug, bad_slug, payload)
        with pytest.raises(BestiaryNotFoundError):
            store.delete_entry(slug, bad_slug)


def test_bestiary_routes_invalid_payload_return_422(tmp_path: Path) -> None:
    client = _make_client(tmp_path)
    slug = _create_campaign(client, profile="dnd5e")

    assert (
        client.post(
            f"/api/campaigns/{slug}/bestiary",
            json={"name": "   ", "role": "Minion", "threat_value": 10.0, "max_hp": 5},
        ).status_code
        == 422
    )
    assert (
        client.put(
            f"/api/campaigns/{slug}/bestiary/goblin",
            json={"name": "Goblin", "role": "Minion", "threat_value": -1.0, "max_hp": 0},
        ).status_code
        == 422
    )
    assert (
        client.post(
            f"/api/campaigns/{slug}/bestiary/draft",
            json={"prompt": "   "},
        ).status_code
        == 422
    )
