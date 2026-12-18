import re
from pathlib import Path

import yaml
from fastapi.testclient import TestClient


def _frontmatter_of(raw: str) -> dict[str, object]:
    match = re.match(r"\A---\n(.*?)\n---\n", raw, re.DOTALL)
    assert match is not None
    loaded = yaml.safe_load(match.group(1))
    assert isinstance(loaded, dict)
    return loaded


def _create_campaign(client: TestClient, name: str = "Sunken Crown") -> str:
    res = client.post(
        "/api/campaigns",
        json={"name": name, "description": "A drowned kingdom."},
    )
    assert res.status_code == 201
    return str(res.json()["slug"])


def test_session_crud_and_markdown_persistence(client: TestClient, workspace_dir: Path) -> None:
    campaign_slug = _create_campaign(client)

    # Initially contains auto-created Session 0
    list_res = client.get(f"/api/campaigns/{campaign_slug}/sessions")
    assert list_res.status_code == 200
    assert [s["slug"] for s in list_res.json()] == ["session-0"]

    # Create session with prep, play_log, recap, and dm_only_notes
    create_res = client.post(
        f"/api/campaigns/{campaign_slug}/sessions",
        json={
            "title": "Session 1: The Flooded Gate",
            "session_number": 1,
            "prep": "Party approaches the sunken causeway.",
            "play_log": "Mira ferried the party across the marsh.",
            "recap": "The outer seal was broken at dusk.",
            "dm_only_notes": "The ferryman works for the Sunken Crown.",
        },
    )
    assert create_res.status_code == 201
    created = create_res.json()
    assert created["slug"] == "session-1-the-flooded-gate"
    assert created["title"] == "Session 1: The Flooded Gate"
    assert created["session_number"] == 1
    assert created["prep"] == "Party approaches the sunken causeway."
    assert created["play_log"] == "Mira ferried the party across the marsh."
    assert created["recap"] == "The outer seal was broken at dusk."
    assert created["dm_only_notes"] == "The ferryman works for the Sunken Crown."
    assert created["created_at"]
    assert created["updated_at"]

    # Verify plain Markdown file on disk with YAML frontmatter and dm-only demarcation
    md_path = workspace_dir / campaign_slug / "sessions" / "session-1-the-flooded-gate.md"
    assert md_path.is_file()
    raw = md_path.read_text(encoding="utf-8")
    assert raw.startswith("---\n")
    frontmatter = _frontmatter_of(raw)
    assert frontmatter["title"] == "Session 1: The Flooded Gate"
    assert frontmatter["session_number"] == 1
    assert "## Prep" in raw
    assert "Party approaches the sunken causeway." in raw
    assert "## Play Log" in raw
    assert "## Recap" in raw
    assert ":::dm-only" in raw
    assert "The ferryman works for the Sunken Crown." in raw
    assert created["markdown"] == raw

    # List returns summary (Session 0 + Session 1)
    list_after = client.get(f"/api/campaigns/{campaign_slug}/sessions")
    assert list_after.status_code == 200
    items = list_after.json()
    assert len(items) == 2
    by_slug = {item["slug"]: item for item in items}
    assert by_slug["session-1-the-flooded-gate"]["title"] == "Session 1: The Flooded Gate"
    assert by_slug["session-1-the-flooded-gate"]["session_number"] == 1

    # Get returns full detail
    get_res = client.get(f"/api/campaigns/{campaign_slug}/sessions/session-1-the-flooded-gate")
    assert get_res.status_code == 200
    assert get_res.json()["dm_only_notes"] == "The ferryman works for the Sunken Crown."

    # Update persists changes to disk
    update_res = client.put(
        f"/api/campaigns/{campaign_slug}/sessions/session-1-the-flooded-gate",
        json={
            "title": "Session 1: The Flooded Gate (Revised)",
            "session_number": 1,
            "prep": "Updated prep notes.",
            "play_log": "Updated play log.",
            "recap": "Updated recap.",
            "dm_only_notes": "Secret twist updated.",
        },
    )
    assert update_res.status_code == 200
    updated = update_res.json()
    assert updated["title"] == "Session 1: The Flooded Gate (Revised)"
    assert updated["prep"] == "Updated prep notes."
    assert updated["dm_only_notes"] == "Secret twist updated."
    assert "Secret twist updated." in md_path.read_text(encoding="utf-8")

    # Delete removes the Markdown file
    del_res = client.delete(f"/api/campaigns/{campaign_slug}/sessions/session-1-the-flooded-gate")
    assert del_res.status_code == 204
    assert not md_path.exists()
    assert (
        client.get(
            f"/api/campaigns/{campaign_slug}/sessions/session-1-the-flooded-gate"
        ).status_code
        == 404
    )


def test_session_duplicate_and_not_found_errors(client: TestClient) -> None:
    campaign_slug = _create_campaign(client)

    first = client.post(
        f"/api/campaigns/{campaign_slug}/sessions",
        json={"title": "Opening Night"},
    )
    assert first.status_code == 201

    dup = client.post(
        f"/api/campaigns/{campaign_slug}/sessions",
        json={"title": "Opening Night"},
    )
    assert dup.status_code == 409

    assert client.get("/api/campaigns/missing-campaign/sessions").status_code == 404
    assert client.get(f"/api/campaigns/{campaign_slug}/sessions/nonexistent").status_code == 404


def test_npc_crud_voice_config_and_dm_only_markdown(
    client: TestClient, workspace_dir: Path
) -> None:
    campaign_slug = _create_campaign(client)

    assert client.get(f"/api/campaigns/{campaign_slug}/npcs").json() == []

    create_res = client.post(
        f"/api/campaigns/{campaign_slug}/npcs",
        json={
            "name": "Mira the Ferryman",
            "role": "River Guide",
            "voice": {"provider": "kokoro", "voice_id": "af_heart"},
            "relationships": [
                "Owes a debt to Captain Vane",
                "Distrusts the Lantern Guild",
            ],
            "public_knowledge": "Knows the safe channels through the Black Marsh.",
            "dm_only_notes": "Secretly reports party movements to the Sunken Crown.",
        },
    )
    assert create_res.status_code == 201
    created = create_res.json()
    assert created["slug"] == "mira-the-ferryman"
    assert created["name"] == "Mira the Ferryman"
    assert created["role"] == "River Guide"
    assert created["voice"] == {"provider": "kokoro", "voice_id": "af_heart"}
    assert created["relationships"] == [
        "Owes a debt to Captain Vane",
        "Distrusts the Lantern Guild",
    ]
    assert created["public_knowledge"] == "Knows the safe channels through the Black Marsh."
    assert created["dm_only_notes"] == "Secretly reports party movements to the Sunken Crown."

    md_path = workspace_dir / campaign_slug / "npcs" / "mira-the-ferryman.md"
    assert md_path.is_file()
    raw = md_path.read_text(encoding="utf-8")
    assert raw.startswith("---\n")
    assert "provider: kokoro" in raw
    assert "voice_id: af_heart" in raw
    assert "## Relationships" in raw
    assert "- Owes a debt to Captain Vane" in raw
    assert "## Public Knowledge" in raw
    assert ":::dm-only" in raw
    assert "Secretly reports party movements to the Sunken Crown." in raw
    assert created["markdown"] == raw

    list_res = client.get(f"/api/campaigns/{campaign_slug}/npcs")
    assert list_res.status_code == 200
    items = list_res.json()
    assert len(items) == 1
    assert items[0]["slug"] == "mira-the-ferryman"
    assert items[0]["voice"] == {"provider": "kokoro", "voice_id": "af_heart"}

    get_res = client.get(f"/api/campaigns/{campaign_slug}/npcs/mira-the-ferryman")
    assert get_res.status_code == 200
    assert get_res.json()["role"] == "River Guide"

    update_res = client.put(
        f"/api/campaigns/{campaign_slug}/npcs/mira-the-ferryman",
        json={
            "name": "Mira the Ferryman",
            "role": "Smuggler & River Guide",
            "voice": {"provider": "elevenlabs", "voice_id": "el_mira_01"},
            "relationships": ["Allied with the party"],
            "public_knowledge": "Revealed the hidden dock.",
            "dm_only_notes": "Has the second key hidden in her oar.",
        },
    )
    assert update_res.status_code == 200
    updated = update_res.json()
    assert updated["voice"] == {"provider": "elevenlabs", "voice_id": "el_mira_01"}
    assert updated["relationships"] == ["Allied with the party"]
    assert "voice_id: el_mira_01" in md_path.read_text(encoding="utf-8")

    del_res = client.delete(f"/api/campaigns/{campaign_slug}/npcs/mira-the-ferryman")
    assert del_res.status_code == 204
    assert not md_path.exists()
    assert client.get(f"/api/campaigns/{campaign_slug}/npcs/mira-the-ferryman").status_code == 404


def test_npc_duplicate_and_validation_errors(client: TestClient) -> None:
    campaign_slug = _create_campaign(client)
    assert (
        client.post(
            f"/api/campaigns/{campaign_slug}/npcs",
            json={"name": "Captain Vane"},
        ).status_code
        == 201
    )
    assert (
        client.post(
            f"/api/campaigns/{campaign_slug}/npcs",
            json={"name": "Captain Vane"},
        ).status_code
        == 409
    )
    assert (
        client.post(
            f"/api/campaigns/{campaign_slug}/npcs",
            json={"name": "   "},
        ).status_code
        == 422
    )


def test_plot_thread_crud_and_dm_only_markdown(client: TestClient, workspace_dir: Path) -> None:
    campaign_slug = _create_campaign(client)

    assert client.get(f"/api/campaigns/{campaign_slug}/plot-threads").json() == []

    create_res = client.post(
        f"/api/campaigns/{campaign_slug}/plot-threads",
        json={
            "title": "The Sunken Crown",
            "status": "active",
            "what_happened": "An ancient reliquary vanished from the abbey vault.",
            "active_tensions": "The Lantern Guild blames the riverfolk.",
            "what_might_happen": "Flooding of the lower ward if the crown is submerged.",
            "dm_only_notes": "The abbot staged the theft to draw out the cult.",
        },
    )
    assert create_res.status_code == 201
    created = create_res.json()
    assert created["slug"] == "the-sunken-crown"
    assert created["title"] == "The Sunken Crown"
    assert created["status"] == "active"
    assert created["what_happened"] == "An ancient reliquary vanished from the abbey vault."
    assert created["active_tensions"] == "The Lantern Guild blames the riverfolk."
    assert created["what_might_happen"] == "Flooding of the lower ward if the crown is submerged."
    assert created["dm_only_notes"] == "The abbot staged the theft to draw out the cult."

    md_path = workspace_dir / campaign_slug / "plot-threads" / "the-sunken-crown.md"
    assert md_path.is_file()
    raw = md_path.read_text(encoding="utf-8")
    assert raw.startswith("---\n")
    assert "status: active" in raw
    assert "## What Happened" in raw
    assert "## Active Tensions" in raw
    assert "## What Might Happen" in raw
    assert ":::dm-only" in raw
    assert "The abbot staged the theft to draw out the cult." in raw
    assert created["markdown"] == raw

    list_res = client.get(f"/api/campaigns/{campaign_slug}/plot-threads")
    assert list_res.status_code == 200
    items = list_res.json()
    assert len(items) == 1
    assert items[0]["slug"] == "the-sunken-crown"
    assert items[0]["status"] == "active"

    update_res = client.put(
        f"/api/campaigns/{campaign_slug}/plot-threads/the-sunken-crown",
        json={
            "title": "The Sunken Crown",
            "status": "resolved",
            "what_happened": "The crown was recovered and sealed.",
            "active_tensions": "None.",
            "what_might_happen": "Cult remnants may retaliate next season.",
            "dm_only_notes": "The abbot still holds a shard.",
        },
    )
    assert update_res.status_code == 200
    assert update_res.json()["status"] == "resolved"
    assert "status: resolved" in md_path.read_text(encoding="utf-8")

    del_res = client.delete(f"/api/campaigns/{campaign_slug}/plot-threads/the-sunken-crown")
    assert del_res.status_code == 204
    assert not md_path.exists()
    assert (
        client.get(f"/api/campaigns/{campaign_slug}/plot-threads/the-sunken-crown").status_code
        == 404
    )


def test_entities_preserve_external_markdown_edits(client: TestClient, workspace_dir: Path) -> None:
    campaign_slug = _create_campaign(client)
    thread_path = workspace_dir / campaign_slug / "plot-threads" / "guild-schism.md"
    thread_path.write_text(
        "---\n"
        "slug: guild-schism\n"
        "title: Guild Schism\n"
        "status: dormant\n"
        "---\n\n"
        "# Guild Schism\n\n"
        "## What Happened\n\n"
        "Two rival captains split the fleet.\n\n"
        "## Active Tensions\n\n"
        "Dockworkers refuse to load either ship.\n\n"
        "## What Might Happen\n\n"
        "Open mutiny at high tide.\n\n"
        "## DM-Only Notes\n\n"
        ":::dm-only\n"
        "Both captains are funded by the same banker.\n"
        ":::\n",
        encoding="utf-8",
    )

    get_res = client.get(f"/api/campaigns/{campaign_slug}/plot-threads/guild-schism")
    assert get_res.status_code == 200
    data = get_res.json()
    assert data["title"] == "Guild Schism"
    assert data["status"] == "dormant"
    assert data["what_happened"] == "Two rival captains split the fleet."
    assert data["dm_only_notes"] == "Both captains are funded by the same banker."


def test_entity_visibility_and_external_metadata_preserved_on_update(
    client: TestClient, workspace_dir: Path
) -> None:
    campaign_slug = _create_campaign(client)
    npc_path = workspace_dir / campaign_slug / "npcs" / "the-abbot.md"
    npc_path.write_text(
        "---\n"
        "slug: the-abbot\n"
        "name: The Abbot\n"
        "role: Secret Mastermind\n"
        "visibility: dm-only\n"
        "tags:\n"
        "  - cult\n"
        "  - abbey\n"
        "voice:\n"
        "  provider: kokoro\n"
        "  voice_id: bm_george\n"
        "---\n\n"
        "# The Abbot\n\n"
        "## Relationships\n\n"
        "- Commands the Sunken Crown\n\n"
        "## Public Knowledge\n\n"
        "Pious keeper of the abbey.\n\n"
        "## DM-Only Notes\n\n"
        ":::dm-only\n"
        "## True Motive\n\n"
        "Plans to flood the lower ward.\n"
        ":::\n\n"
        "## Custom Obsidian Notes\n\n"
        "Keep this manual section untouched.\n",
        encoding="utf-8",
    )

    loaded = client.get(f"/api/campaigns/{campaign_slug}/npcs/the-abbot")
    assert loaded.status_code == 200
    assert loaded.json()["visibility"] == "dm-only"
    assert "## True Motive" in loaded.json()["dm_only_notes"]

    updated = client.put(
        f"/api/campaigns/{campaign_slug}/npcs/the-abbot",
        json={
            "name": "The Abbot",
            "role": "Secret Mastermind",
            "visibility": "dm-only",
            "voice": {"provider": "kokoro", "voice_id": "bm_george"},
            "relationships": ["Commands the Sunken Crown"],
            "public_knowledge": "Pious keeper of the abbey.",
            "dm_only_notes": "## True Motive\n\nPlans to flood the lower ward at midnight.",
        },
    )
    assert updated.status_code == 200
    assert updated.json()["visibility"] == "dm-only"
    raw = npc_path.read_text(encoding="utf-8")
    assert "visibility: dm-only" in raw
    assert "tags:" in raw
    assert "- cult" in raw
    assert "## Custom Obsidian Notes" in raw
    assert "Keep this manual section untouched." in raw
    assert "## True Motive" in raw


def test_update_preserves_preamble_and_custom_heading(
    client: TestClient, workspace_dir: Path
) -> None:
    campaign_slug = _create_campaign(client)
    create_res = client.post(
        f"/api/campaigns/{campaign_slug}/sessions",
        json={"title": "Opening Night", "prep": "Original prep."},
    )
    assert create_res.status_code == 201
    md_path = workspace_dir / campaign_slug / "sessions" / "opening-night.md"
    hand_edited = md_path.read_text(encoding="utf-8").replace(
        "# Opening Night",
        "# Opening Night — Director's Cut\n\nHouse rule reminder: roll attack dice in the open.",
        1,
    )
    md_path.write_text(hand_edited, encoding="utf-8")

    update_res = client.put(
        f"/api/campaigns/{campaign_slug}/sessions/opening-night",
        json={
            "title": "Opening Night",
            "prep": "Revised prep.",
            "recap": "The gate fell.",
        },
    )
    assert update_res.status_code == 200
    raw = md_path.read_text(encoding="utf-8")
    assert "# Opening Night — Director's Cut" in raw
    assert "House rule reminder: roll attack dice in the open." in raw
    assert "Revised prep." in raw
    assert "Original prep." not in raw


def test_update_keeps_heading_when_dm_only_block_precedes_it(
    client: TestClient, workspace_dir: Path
) -> None:
    """A :::dm-only block before the H1 must not bury or displace the heading.

    Regression test for #43: parsing a hand-edited file whose ``:::dm-only``
    block precedes the ``# `` title must capture the title as ``heading`` and
    preserve it as the document's first line on update, instead of leaving a
    dangling empty heading and burying the real H1 in the preamble.
    """
    campaign_slug = _create_campaign(client)
    npc_path = workspace_dir / campaign_slug / "npcs" / "key-master.md"
    npc_path.write_text(
        "---\n"
        "slug: key-master\n"
        "name: The Key Master\n"
        "role: Gatekeeper\n"
        "---\n\n"
        ":::dm-only\n"
        "The key is hidden behind the third shelf.\n"
        ":::\n\n"
        "# The Key Master\n\n"
        "A grim gatekeeper.\n\n"
        "## Relationships\n\n"
        "- Knows where the bodies are buried\n\n",
        encoding="utf-8",
    )

    loaded = client.get(f"/api/campaigns/{campaign_slug}/npcs/key-master")
    assert loaded.status_code == 200
    assert loaded.json()["name"] == "The Key Master"

    update_res = client.put(
        f"/api/campaigns/{campaign_slug}/npcs/key-master",
        json={
            "name": "The Key Master",
            "role": "Gatekeeper",
            "visibility": "public",
            "voice": {"provider": "kokoro", "voice_id": "af_heart"},
            "relationships": ["Knows where the bodies are buried"],
            "public_knowledge": "A grim gatekeeper.",
            "dm_only_notes": "The key is hidden behind the third shelf.",
        },
    )
    assert update_res.status_code == 200
    raw = npc_path.read_text(encoding="utf-8")

    # The H1 must remain the first line of the document body (right after the
    # frontmatter separator), not a dangling empty heading.
    assert "---\n\n# The Key Master" in raw
    assert "---\n\n# \n" not in raw

    # The dm-only block and its content survive the update.
    assert "The key is hidden behind the third shelf." in raw
    assert raw.count("# The Key Master") == 1


def test_dm_only_section_with_trailing_content_round_trips_cleanly(
    client: TestClient, workspace_dir: Path
) -> None:
    campaign_slug = _create_campaign(client)
    thread_path = workspace_dir / campaign_slug / "plot-threads" / "smugglers-tithe.md"
    thread_path.write_text(
        "---\n"
        "slug: smugglers-tithe\n"
        "title: Smuggler's Tithe\n"
        "status: active\n"
        "---\n\n"
        "# Smuggler's Tithe\n\n"
        "## What Happened\n\n"
        "A tithe crate vanished from the marsh dock.\n\n"
        "## Active Tensions\n\n"
        "The guild wants answers.\n\n"
        "## What Might Happen\n\n"
        "Retaliation at the next moon.\n\n"
        "## DM-Only Notes\n\n"
        ":::dm-only\n"
        "The ferryman staged the theft.\n"
        ":::\n\n"
        "Loose end: the dock ledger page is missing.\n",
        encoding="utf-8",
    )

    loaded = client.get(f"/api/campaigns/{campaign_slug}/plot-threads/smugglers-tithe")
    assert loaded.status_code == 200
    notes = loaded.json()["dm_only_notes"]
    assert ":::" not in notes
    assert "The ferryman staged the theft." in notes
    assert "Loose end: the dock ledger page is missing." in notes

    # Saving the parsed value back must not nest or grow the fences
    update_res = client.put(
        f"/api/campaigns/{campaign_slug}/plot-threads/smugglers-tithe",
        json={
            "title": "Smuggler's Tithe",
            "status": "active",
            "what_happened": "A tithe crate vanished from the marsh dock.",
            "active_tensions": "The guild wants answers.",
            "what_might_happen": "Retaliation at the next moon.",
            "dm_only_notes": notes,
        },
    )
    assert update_res.status_code == 200
    raw = thread_path.read_text(encoding="utf-8")
    assert raw.count(":::dm-only") == 1
    assert ":::dm-only\n:::" not in raw
    reread = client.get(f"/api/campaigns/{campaign_slug}/plot-threads/smugglers-tithe")
    assert reread.json()["dm_only_notes"] == notes


def test_relationships_round_trip_from_hand_edited_list_styles(
    client: TestClient, workspace_dir: Path
) -> None:
    campaign_slug = _create_campaign(client)
    npc_path = workspace_dir / campaign_slug / "npcs" / "old-capt-vane.md"
    npc_path.write_text(
        "---\n"
        "slug: old-capt-vane\n"
        "name: Old Capt. Vane\n"
        "role: Retired Smuggler\n"
        "---\n\n"
        "# Old Capt. Vane\n\n"
        "## Relationships\n\n"
        "1. Owes the harbor master three favors\n"
        "2.  Hates the press gang\n"
        "* Distrusts the Lantern Guild\n"
        "Sells maps to the sunken causeway\n"
        "- Owes a debt to Captain Vane\n\n"
        "## Public Knowledge\n\n"
        "Knows every tide table by heart.\n",
        encoding="utf-8",
    )

    loaded = client.get(f"/api/campaigns/{campaign_slug}/npcs/old-capt-vane")
    assert loaded.status_code == 200
    assert loaded.json()["relationships"] == [
        "Owes the harbor master three favors",
        "Hates the press gang",
        "Distrusts the Lantern Guild",
        "Sells maps to the sunken causeway",
        "Owes a debt to Captain Vane",
    ]

    update_res = client.put(
        f"/api/campaigns/{campaign_slug}/npcs/old-capt-vane",
        json={
            "name": "Old Capt. Vane",
            "role": "Retired Smuggler",
            "relationships": loaded.json()["relationships"],
            "public_knowledge": "Knows every tide table by heart.",
        },
    )
    assert update_res.status_code == 200
    raw = npc_path.read_text(encoding="utf-8")
    for relationship in loaded.json()["relationships"]:
        assert relationship in raw


def test_visibility_write_validation_rejects_unknown_tags(
    client: TestClient,
) -> None:
    campaign_slug = _create_campaign(client)
    assert (
        client.post(
            f"/api/campaigns/{campaign_slug}/sessions",
            json={"title": "Hidden Session", "visibility": "secret"},
        ).status_code
        == 422
    )
    assert (
        client.post(
            f"/api/campaigns/{campaign_slug}/npcs",
            json={"name": "Hidden NPC", "visibility": "dm_only"},
        ).status_code
        == 422
    )
    assert (
        client.post(
            f"/api/campaigns/{campaign_slug}/plot-threads",
            json={"title": "Hidden Thread", "visibility": "secret"},
        ).status_code
        == 422
    )
    # npc:<slug> tags from the ADR-0002 grammar are accepted
    scoped = client.post(
        f"/api/campaigns/{campaign_slug}/npcs",
        json={"name": "Mira", "visibility": "npc:mira"},
    )
    assert scoped.status_code == 201
    assert scoped.json()["visibility"] == "npc:mira"


def test_visibility_round_trip_for_sessions_and_plot_threads(
    client: TestClient, workspace_dir: Path
) -> None:
    campaign_slug = _create_campaign(client)
    session_res = client.post(
        f"/api/campaigns/{campaign_slug}/sessions",
        json={"title": "Closed Table", "visibility": "dm-only"},
    )
    assert session_res.status_code == 201
    session_path = workspace_dir / campaign_slug / "sessions" / "closed-table.md"
    assert "visibility: dm-only" in session_path.read_text(encoding="utf-8")

    thread_res = client.post(
        f"/api/campaigns/{campaign_slug}/plot-threads",
        json={"title": "Quiet Coup", "visibility": "dm-only"},
    )
    assert thread_res.status_code == 201
    update_res = client.put(
        f"/api/campaigns/{campaign_slug}/plot-threads/quiet-coup",
        json={"title": "Quiet Coup", "status": "active", "visibility": "dm-only"},
    )
    assert update_res.status_code == 200
    assert update_res.json()["visibility"] == "dm-only"
    thread_path = workspace_dir / campaign_slug / "plot-threads" / "quiet-coup.md"
    assert "visibility: dm-only" in thread_path.read_text(encoding="utf-8")


def test_read_paths_do_not_create_entity_directories(
    client: TestClient, workspace_dir: Path
) -> None:
    import shutil

    campaign_slug = _create_campaign(client)
    campaign_dir = workspace_dir / campaign_slug
    for subdir in ("sessions", "npcs", "plot-threads"):
        shutil.rmtree(campaign_dir / subdir)

    assert client.get(f"/api/campaigns/{campaign_slug}/sessions").json() == []
    assert client.get(f"/api/campaigns/{campaign_slug}/npcs").json() == []
    assert client.get(f"/api/campaigns/{campaign_slug}/plot-threads").json() == []
    assert client.get(f"/api/campaigns/{campaign_slug}/npcs/ghost").status_code == 404
    for subdir in ("sessions", "npcs", "plot-threads"):
        assert not (campaign_dir / subdir).exists()

    # Write paths still create the directory on demand
    assert (
        client.post(
            f"/api/campaigns/{campaign_slug}/npcs",
            json={"name": "Late Arrival"},
        ).status_code
        == 201
    )
    assert (campaign_dir / "npcs" / "late-arrival.md").is_file()


def test_whitespace_only_titles_and_names_are_rejected(client: TestClient) -> None:
    campaign_slug = _create_campaign(client)
    assert (
        client.post(
            f"/api/campaigns/{campaign_slug}/sessions",
            json={"title": "   "},
        ).status_code
        == 422
    )
    assert (
        client.post(
            f"/api/campaigns/{campaign_slug}/npcs",
            json={"name": "\t\n "},
        ).status_code
        == 422
    )
    assert (
        client.post(
            f"/api/campaigns/{campaign_slug}/plot-threads",
            json={"title": "   "},
        ).status_code
        == 422
    )


def test_session_zero_and_npc_voice_round_trip(client: TestClient, workspace_dir: Path) -> None:
    campaign_slug = _create_campaign(client)

    sess_zero = client.post(
        f"/api/campaigns/{campaign_slug}/sessions",
        json={"title": "Session Zero", "session_number": 0, "prep": "Safety tools"},
    )
    assert sess_zero.status_code == 201
    assert sess_zero.json()["session_number"] == 0
    sess_loaded = client.get(f"/api/campaigns/{campaign_slug}/sessions/session-zero")
    assert sess_loaded.status_code == 200
    assert sess_loaded.json()["session_number"] == 0

    npc = client.post(
        f"/api/campaigns/{campaign_slug}/npcs",
        json={
            "name": "Captain Vael",
            "role": "Harbor Master",
            "visibility": "npc:captain-vael",
            "voice": {"provider": "piper", "voice_id": "en_US-lessac-medium"},
            "public_knowledge": "Knows the tide tables.",
            "dm_only_notes": "Smuggles black lotus.",
        },
    )
    assert npc.status_code == 201
    npc_path = workspace_dir / campaign_slug / "npcs" / "captain-vael.md"
    assert "provider: piper" in npc_path.read_text(encoding="utf-8")

    updated = client.put(
        f"/api/campaigns/{campaign_slug}/npcs/captain-vael",
        json={
            "name": "Captain Vael",
            "role": "Harbor Master",
            "visibility": "npc:captain-vael",
            "voice": {"provider": "piper", "voice_id": "en_US-lessac-medium"},
            "public_knowledge": "Knows the tide tables and reef passes.",
            "dm_only_notes": "Smuggles black lotus.",
        },
    )
    assert updated.status_code == 200
    body = updated.json()
    assert body["visibility"] == "npc:captain-vael"
    assert body["voice"] == {"provider": "piper", "voice_id": "en_US-lessac-medium"}
    assert body["dm_only_notes"] == "Smuggles black lotus."


def test_hand_edited_unknown_visibility_tag_reads_as_dm_only_and_file_is_untouched(
    client: TestClient, workspace_dir: Path
) -> None:
    campaign_slug = _create_campaign(client)
    res = client.post(
        f"/api/campaigns/{campaign_slug}/npcs",
        json={"name": "Mira the Ferryman", "visibility": "public"},
    )
    assert res.status_code == 201
    md_path = workspace_dir / campaign_slug / "npcs" / "mira-the-ferryman.md"
    edited = md_path.read_text().replace("visibility: public", "visibility: Secret")
    assert edited != md_path.read_text()
    md_path.write_text(edited)

    got = client.get(f"/api/campaigns/{campaign_slug}/npcs/mira-the-ferryman")
    assert got.status_code == 200
    assert got.json()["visibility"] == "dm-only"
    assert md_path.read_text() == edited
