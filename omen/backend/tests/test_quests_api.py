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


def test_quest_crud_and_markdown_persistence(client: TestClient, workspace_dir: Path) -> None:
    campaign_slug = _create_campaign(client)

    # Initially empty
    list_res = client.get(f"/api/campaigns/{campaign_slug}/quests")
    assert list_res.status_code == 200
    assert list_res.json() == []

    # Create quest with all structured fields
    create_res = client.post(
        f"/api/campaigns/{campaign_slug}/quests",
        json={
            "title": "Recover the Tide Bell",
            "status": "active",
            "visibility": "public",
            "objective": "Retrieve the bronze Tide Bell from the sunken belfry.",
            "quest_giver": "Harbormaster Mira",
            "stakes_rewards": "200 gp and safe passage across the outer shoals.",
            "dm_only_notes": "Ringing the bell wakes the sleeping leviathan.",
        },
    )
    assert create_res.status_code == 201
    created = create_res.json()
    assert created["slug"] == "recover-the-tide-bell"
    assert created["title"] == "Recover the Tide Bell"
    assert created["status"] == "active"
    assert created["visibility"] == "public"
    assert created["objective"] == "Retrieve the bronze Tide Bell from the sunken belfry."
    assert created["quest_giver"] == "Harbormaster Mira"
    assert created["stakes_rewards"] == "200 gp and safe passage across the outer shoals."
    assert created["dm_only_notes"] == "Ringing the bell wakes the sleeping leviathan."
    assert created["created_at"]
    assert created["updated_at"]

    # Verify plain Markdown file on disk in quests/ with YAML frontmatter and dm-only demarcation
    md_path = workspace_dir / campaign_slug / "quests" / "recover-the-tide-bell.md"
    assert md_path.is_file()
    raw = md_path.read_text(encoding="utf-8")
    assert raw.startswith("---\n")
    frontmatter = _frontmatter_of(raw)
    assert frontmatter["slug"] == "recover-the-tide-bell"
    assert frontmatter["title"] == "Recover the Tide Bell"
    assert frontmatter["status"] == "active"
    assert frontmatter["visibility"] == "public"
    assert frontmatter["quest_giver"] == "Harbormaster Mira"
    assert "## Objective" in raw
    assert "Retrieve the bronze Tide Bell from the sunken belfry." in raw
    assert "## Stakes & Rewards" in raw
    assert "200 gp and safe passage across the outer shoals." in raw
    assert ":::dm-only" in raw
    assert "Ringing the bell wakes the sleeping leviathan." in raw
    assert created["markdown"] == raw

    # List returns summary
    list_after = client.get(f"/api/campaigns/{campaign_slug}/quests")
    assert list_after.status_code == 200
    items = list_after.json()
    assert len(items) == 1
    assert items[0]["slug"] == "recover-the-tide-bell"
    assert items[0]["title"] == "Recover the Tide Bell"
    assert items[0]["status"] == "active"
    assert items[0]["visibility"] == "public"
    assert items[0]["quest_giver"] == "Harbormaster Mira"

    # Get returns full detail
    get_res = client.get(f"/api/campaigns/{campaign_slug}/quests/recover-the-tide-bell")
    assert get_res.status_code == 200
    assert get_res.json()["dm_only_notes"] == "Ringing the bell wakes the sleeping leviathan."

    # Update persists changes to disk
    update_res = client.put(
        f"/api/campaigns/{campaign_slug}/quests/recover-the-tide-bell",
        json={
            "title": "Recover the Tide Bell (Completed)",
            "status": "completed",
            "visibility": "npc:mira",
            "objective": "Delivered the Tide Bell to the harbor tower.",
            "quest_giver": "Harbormaster Mira",
            "stakes_rewards": "Paid 200 gp; harbor guild owes a favor.",
            "dm_only_notes": "The leviathan stirred in the deep.",
        },
    )
    assert update_res.status_code == 200
    updated = update_res.json()
    assert updated["title"] == "Recover the Tide Bell (Completed)"
    assert updated["status"] == "completed"
    assert updated["visibility"] == "npc:mira"
    assert updated["dm_only_notes"] == "The leviathan stirred in the deep."
    assert "The leviathan stirred in the deep." in md_path.read_text(encoding="utf-8")

    # Delete removes the Markdown file
    del_res = client.delete(f"/api/campaigns/{campaign_slug}/quests/recover-the-tide-bell")
    assert del_res.status_code == 204
    assert not md_path.exists()
    assert (
        client.get(f"/api/campaigns/{campaign_slug}/quests/recover-the-tide-bell").status_code
        == 404
    )


def test_quest_validation_and_error_cases(client: TestClient) -> None:
    campaign_slug = _create_campaign(client)

    # Duplicate quest returns 409
    first = client.post(
        f"/api/campaigns/{campaign_slug}/quests",
        json={"title": "Clear the Old Mill"},
    )
    assert first.status_code == 201
    dup = client.post(
        f"/api/campaigns/{campaign_slug}/quests",
        json={"title": "Clear the Old Mill"},
    )
    assert dup.status_code == 409

    # Missing quest returns 404
    assert client.get(f"/api/campaigns/{campaign_slug}/quests/missing").status_code == 404
    assert (
        client.put(
            f"/api/campaigns/{campaign_slug}/quests/missing",
            json={"title": "Missing"},
        ).status_code
        == 404
    )
    assert client.delete(f"/api/campaigns/{campaign_slug}/quests/missing").status_code == 404

    # Invalid visibility tag is rejected (422)
    bad_vis = client.post(
        f"/api/campaigns/{campaign_slug}/quests",
        json={"title": "Secret Errand", "visibility": "players-only"},
    )
    assert bad_vis.status_code == 422

    # Blank title is rejected (422)
    blank_title = client.post(
        f"/api/campaigns/{campaign_slug}/quests",
        json={"title": "   "},
    )
    assert blank_title.status_code == 422


def test_quest_update_preserves_manual_markdown_edits(
    client: TestClient, workspace_dir: Path
) -> None:
    campaign_slug = _create_campaign(client)
    res = client.post(
        f"/api/campaigns/{campaign_slug}/quests",
        json={
            "title": "Escort the Salt Caravan",
            "status": "available",
            "objective": "Guide the wagons safely to Brinewatch.",
        },
    )
    assert res.status_code == 201
    md_path = workspace_dir / campaign_slug / "quests" / "escort-the-salt-caravan.md"
    raw = md_path.read_text(encoding="utf-8")
    # Inject a custom H2 section as a DM editing the file directly
    md_path.write_text(
        raw + "\n## Custom Travel Table\n1. Fog bank\n2. Toll bandits\n", encoding="utf-8"
    )

    update_res = client.put(
        f"/api/campaigns/{campaign_slug}/quests/escort-the-salt-caravan",
        json={
            "title": "Escort the Salt Caravan",
            "status": "active",
            "objective": "Guide the wagons safely to Brinewatch before winter.",
        },
    )
    assert update_res.status_code == 200
    updated_raw = md_path.read_text(encoding="utf-8")
    assert "## Custom Travel Table" in updated_raw
    assert "1. Fog bank" in updated_raw
    assert "Guide the wagons safely to Brinewatch before winter." in updated_raw


def test_quest_spoiler_gate_in_npc_dialogue(workspace_dir: Path) -> None:
    from fakes import FakeLLMProvider

    from omen.main import create_app
    from omen.models import QuestDetail
    from omen.npc_context import npc_view

    # Direct npc_view checks for all 5 tag classes (public, npc:<self>, npc:<other>, dm-only, malformed)
    def _make_quest(visibility: str) -> QuestDetail:
        return QuestDetail(
            slug="q1",
            title="Tide Bell",
            status="active",
            visibility=visibility,
            quest_giver="Mira",
            objective="Find the bell.",
            stakes_rewards="200 gp",
            dm_only_notes="TOP_SECRET_LEVIATHAN",
            created_at="",
            updated_at="",
            markdown="",
        )

    pub_view = npc_view("quest", _make_quest("public"), "mira")
    assert pub_view is not None
    assert pub_view["objective"] == "Find the bell."
    assert "dm_only_notes" not in pub_view

    self_view = npc_view("quest", _make_quest("npc:mira"), "mira")
    assert self_view is not None
    assert self_view["title"] == "Tide Bell"

    assert npc_view("quest", _make_quest("npc:corvus"), "mira") is None
    assert npc_view("quest", _make_quest("dm-only"), "mira") is None
    assert npc_view("quest", _make_quest("malformed-tag"), "mira") is None

    # End-to-end NPC dialogue seam via TestClient + FakeLLMProvider
    fake_llm = FakeLLMProvider(tokens=["Aye, the bell waits."])
    app = create_app(workspace_dir=workspace_dir, llm_provider=fake_llm)
    client = TestClient(app)

    campaign_slug = _create_campaign(client)
    npc_res = client.post(
        f"/api/campaigns/{campaign_slug}/npcs",
        json={"name": "Mira", "role": "Harbormaster", "visibility": "public"},
    )
    assert npc_res.status_code == 201
    npc_slug = npc_res.json()["slug"]

    for payload in [
        {
            "title": "Public Quest",
            "visibility": "public",
            "objective": "PUBLIC_QUEST_OBJECTIVE",
            "dm_only_notes": "PUBLIC_QUEST_DM_SECRET",
        },
        {
            "title": "Mira Secret Quest",
            "visibility": f"npc:{npc_slug}",
            "objective": "SELF_NPC_QUEST_OBJECTIVE",
            "dm_only_notes": "SELF_NPC_DM_SECRET",
        },
        {
            "title": "Corvus Secret Quest",
            "visibility": "npc:corvus",
            "objective": "OTHER_NPC_QUEST_OBJECTIVE",
        },
        {
            "title": "DM Secret Quest",
            "visibility": "dm-only",
            "objective": "DM_ONLY_QUEST_OBJECTIVE",
        },
    ]:
        res = client.post(f"/api/campaigns/{campaign_slug}/quests", json=payload)
        assert res.status_code == 201

    dialogue_res = client.post(
        f"/api/campaigns/{campaign_slug}/npcs/{npc_slug}/dialogue",
        json={"prompt": "What work is there at the docks?", "stream_audio": False},
    )
    assert dialogue_res.status_code == 200
    assert len(fake_llm.calls) == 1
    system_prompt = fake_llm.calls[0].messages[0]["content"]
    assert "PUBLIC_QUEST_OBJECTIVE" in system_prompt
    assert "SELF_NPC_QUEST_OBJECTIVE" in system_prompt
    assert "PUBLIC_QUEST_DM_SECRET" not in system_prompt
    assert "SELF_NPC_DM_SECRET" not in system_prompt
    assert "OTHER_NPC_QUEST_OBJECTIVE" not in system_prompt
    assert "DM_ONLY_QUEST_OBJECTIVE" not in system_prompt
