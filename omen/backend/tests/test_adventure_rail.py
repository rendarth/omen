"""Tests for Adventure Rail storage, Markdown round-trip, LLM extraction, and API."""

from pathlib import Path

from fastapi.testclient import TestClient

from omen.adventure_rail import AdventureBeat, AdventureRailStore, AdventureRailWrite
from omen.campaigns import CampaignStore
from omen.main import create_app
from omen.models import CampaignCreate
from tests.fakes import FakeLLMProvider


def _make_client(tmp_path: Path) -> TestClient:
    fake_llm = FakeLLMProvider()
    app = create_app(workspace_dir=tmp_path / "workspace", llm_provider=fake_llm)
    return TestClient(app)


def _make_app_with_fake_llm(tmp_path: Path, tokens: list[str] | None = None):
    fake_llm = FakeLLMProvider(tokens=tokens or ["{}"])
    app = create_app(workspace_dir=tmp_path / "workspace", llm_provider=fake_llm)
    return TestClient(app), fake_llm


def _create_campaign(client: TestClient, slug: str = "ironlands") -> str:
    resp = client.post(
        "/api/campaigns",
        json={"name": "Ironlands", "description": "Cold frontier.", "system_profile": "generic"},
    )
    assert resp.status_code == 201, resp.text
    return slug


def test_create_and_get_adventure_rail(tmp_path: Path) -> None:
    client = _make_client(tmp_path)
    _create_campaign(client)

    payload = {
        "title": "The Sunless Citadel Rail",
        "rail_state": "on-rail",
        "beats": [
            {"title": "Meet the Hook", "status": "pending", "section_reference": "prologue"},
            {"title": "Enter the Citadel", "status": "in_progress", "section_reference": "act1"},
        ],
        "section_references": ["prologue", "act1"],
    }
    create = client.post("/api/campaigns/ironlands/adventure-rail", json=payload)
    assert create.status_code == 201, create.text
    rail = create.json()
    assert rail["slug"] == "rail"
    assert rail["title"] == "The Sunless Citadel Rail"
    assert rail["rail_state"] == "on-rail"
    assert rail["visibility"] == "dm-only"
    assert len(rail["beats"]) == 2
    assert rail["beats"][0]["title"] == "Meet the Hook"
    assert rail["beats"][0]["status"] == "pending"
    assert rail["beats"][0]["section_reference"] == "prologue"
    assert rail["section_references"] == ["prologue", "act1"]
    assert rail["created_at"] == rail["updated_at"]
    assert "markdown" in rail

    # Persisted Markdown has dm-only frontmatter and the beats in YAML.
    md = client.get("/api/campaigns/ironlands/adventure-rail").json()["markdown"]
    assert "visibility: dm-only" in md
    assert "rail_state: on-rail" in md
    assert "- title: Meet the Hook" in md

    get = client.get("/api/campaigns/ironlands/adventure-rail")
    assert get.status_code == 200
    assert get.json()["title"] == "The Sunless Citadel Rail"


def test_get_adventure_rail_not_found(tmp_path: Path) -> None:
    client = _make_client(tmp_path)
    _create_campaign(client)
    resp = client.get("/api/campaigns/ironlands/adventure-rail")
    assert resp.status_code == 404


def test_create_adventure_rail_duplicate(tmp_path: Path) -> None:
    client = _make_client(tmp_path)
    _create_campaign(client)
    payload = {"title": "Rail", "rail_state": "on-rail", "beats": []}
    assert client.post("/api/campaigns/ironlands/adventure-rail", json=payload).status_code == 201
    dup = client.post("/api/campaigns/ironlands/adventure-rail", json=payload)
    assert dup.status_code == 409, dup.text


def test_create_adventure_rail_campaign_missing(tmp_path: Path) -> None:
    client = _make_client(tmp_path)
    resp = client.post(
        "/api/campaigns/nope/adventure-rail",
        json={"title": "Rail", "rail_state": "on-rail"},
    )
    assert resp.status_code == 404


def test_create_adventure_rail_validation_failure(tmp_path: Path) -> None:
    client = _make_client(tmp_path)
    _create_campaign(client)
    resp = client.post(
        "/api/campaigns/ironlands/adventure-rail",
        json={"title": "Rail", "rail_state": "bogus", "beats": []},
    )
    assert resp.status_code == 422, resp.text


def test_update_adventure_rail_preserves_created_at(tmp_path: Path) -> None:
    client = _make_client(tmp_path)
    _create_campaign(client)
    create = client.post(
        "/api/campaigns/ironlands/adventure-rail",
        json={"title": "Rail", "rail_state": "on-rail", "beats": []},
    )
    created_at = create.json()["created_at"]

    update = client.put(
        "/api/campaigns/ironlands/adventure-rail",
        json={
            "title": "Updated Rail",
            "rail_state": "tangent",
            "beats": [{"title": "New Beat", "status": "resolved"}],
            "section_references": ["act3"],
        },
    )
    assert update.status_code == 200, update.text
    rail = update.json()
    assert rail["title"] == "Updated Rail"
    assert rail["rail_state"] == "tangent"
    assert rail["beats"][0]["title"] == "New Beat"
    assert rail["section_references"] == ["act3"]
    assert rail["created_at"] == created_at  # preserved
    assert rail["updated_at"] != created_at  # advanced


def test_update_adventure_rail_not_found(tmp_path: Path) -> None:
    client = _make_client(tmp_path)
    _create_campaign(client)
    resp = client.put(
        "/api/campaigns/ironlands/adventure-rail",
        json={"title": "Rail", "rail_state": "on-rail"},
    )
    assert resp.status_code == 404


def test_adventure_rail_markdown_round_trip_hand_edited(tmp_path: Path) -> None:
    """A hand-edited rail.md round-trips through AdventureRailStore.update() without clobbering (ADR-0001)."""
    hand_edited = """\
---
slug: rail
title: Hand Edited Rail
rail_state: re-converging
beats:
- title: The Hook
  status: pending
  section_reference: prologue
section_references:
- prologue
visibility: dm-only
created_at: "2026-01-01T00:00:00Z"
updated_at: "2026-01-02T00:00:00Z"
---

# Custom DM Heading

A hand-written preamble that must survive the round-trip.

## DM Scratchpad

Keep track of faction clocks here.
"""
    campaigns = CampaignStore(tmp_path)
    campaigns.create(CampaignCreate(name="Ironlands", description=""))
    rail_path = campaigns.get_campaign_dir("ironlands") / "rail.md"
    rail_path.write_text(hand_edited, encoding="utf-8")

    store = AdventureRailStore(campaigns)
    updated = store.update(
        "ironlands",
        AdventureRailWrite(
            title="Hand Edited Rail",
            rail_state="on-rail",
            beats=[
                AdventureBeat(
                    title="The Reveal",
                    status="in_progress",
                    section_reference="act2",
                )
            ],
            section_references=["act2"],
        ),
    )

    assert updated.rail_state == "on-rail"
    assert updated.created_at == "2026-01-01T00:00:00Z"
    assert [b.title for b in updated.beats] == ["The Reveal"]
    assert "# Custom DM Heading" in updated.markdown
    assert "A hand-written preamble that must survive the round-trip." in updated.markdown
    assert "## DM Scratchpad" in updated.markdown
    assert "Keep track of faction clocks here." in updated.markdown


def test_put_adventure_rail_validation_failure(tmp_path: Path) -> None:
    """PUT /adventure-rail rejects invalid payloads with 422."""
    client, _ = _make_app_with_fake_llm(tmp_path)
    _create_campaign(client)
    resp = client.put(
        "/api/campaigns/ironlands/adventure-rail",
        json={"title": "Rail", "rail_state": "not-a-valid-state"},
    )
    assert resp.status_code == 422, resp.text


def test_extract_adventure_rail(tmp_path: Path) -> None:
    client, fake_llm = _make_app_with_fake_llm(
        tmp_path,
        tokens=[
            "{"
            '"title": "Extracted Rail",'
            '"rail_state": "on-rail",'
            '"beats": [{"title": "Enter the Crypt", "status": "pending", "section_reference": "ch1"}],'
            '"section_references": ["ch1"]'
            "}",
        ],
    )
    _create_campaign(client)
    # Attach a rulebook so chunks exist.
    upload = client.post(
        "/api/sourcebooks",
        files={
            "file": (
                "adventure.md",
                b"# Adventure\nThe party enters the crypt at dusk.",
                "text/markdown",
            )
        },
    )
    assert upload.status_code == 201, upload.text
    rulebook_id = upload.json()["id"]

    attach = client.patch(
        "/api/campaigns/ironlands",
        json={"rulebook_ids": [rulebook_id]},
    )
    assert attach.status_code == 200, attach.text

    resp = client.post(
        "/api/campaigns/ironlands/adventure-rail/extract",
        json={"rulebook_ids": [rulebook_id], "instructions": "Focus on the crypt."},
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["title"] == "Extracted Rail"
    assert body["rail_state"] == "on-rail"
    assert len(body["beats"]) == 1
    assert body["beats"][0]["title"] == "Enter the Crypt"
    assert len(fake_llm.calls) == 1
    # The extraction prompt must include the sourcebook chunk content and filename attribution.
    messages = str(fake_llm.calls[0].messages)
    assert "The party enters the crypt at dusk" in messages
    assert "Source: adventure.md" in messages
    assert "Source: source" not in messages


def test_extract_adventure_rail_campaign_missing(tmp_path: Path) -> None:
    client, _ = _make_app_with_fake_llm(tmp_path, tokens=["{}"])
    resp = client.post(
        "/api/campaigns/nope/adventure-rail/extract",
        json={"rulebook_ids": []},
    )
    assert resp.status_code == 404


def test_extract_adventure_rail_no_rulebooks(tmp_path: Path) -> None:
    client, fake_llm = _make_app_with_fake_llm(
        tmp_path,
        tokens=[
            '{"title": "Empty Rail","rail_state": "on-rail","beats": [],"section_references": []}'
        ],
    )
    _create_campaign(client)
    resp = client.post(
        "/api/campaigns/ironlands/adventure-rail/extract",
        json={"rulebook_ids": []},
    )
    assert resp.status_code == 200
    assert resp.json()["title"] == "Empty Rail"
    assert len(fake_llm.calls) == 1


def test_extract_adventure_rail_validation_failure(tmp_path: Path) -> None:
    """A non-list rulebook_ids payload is rejected as 422 before any LLM call."""
    client, fake_llm = _make_app_with_fake_llm(tmp_path)
    _create_campaign(client)
    resp = client.post(
        "/api/campaigns/ironlands/adventure-rail/extract",
        json={"rulebook_ids": "the-sunless-citadel"},
    )
    assert resp.status_code == 422, resp.text
    assert len(fake_llm.calls) == 0


def test_extract_adventure_rail_rejects_unattached_rulebook(tmp_path: Path) -> None:
    """Rulebooks not attached to the campaign are rejected with 400 before any LLM call."""
    client, fake_llm = _make_app_with_fake_llm(tmp_path)
    _create_campaign(client)
    upload = client.post(
        "/api/sourcebooks",
        files={
            "file": (
                "unattached.md",
                b"# Secret\nNot attached to this campaign.",
                "text/markdown",
            )
        },
    )
    assert upload.status_code == 201, upload.text
    rulebook_id = upload.json()["id"]

    resp = client.post(
        "/api/campaigns/ironlands/adventure-rail/extract",
        json={"rulebook_ids": [rulebook_id]},
    )
    assert resp.status_code == 400, resp.text
    assert len(fake_llm.calls) == 0


def _attach_rulebook(client: TestClient, profile_id: str = "generic") -> str:
    upload = client.post(
        "/api/sourcebooks",
        files={
            "file": (
                "srd.md",
                b"# Combat\nTo grapple a creature, make a contested Strength (Athletics) check.\n\n# Magic\nCasting a spell requires verbal, somatic, or material components.",
            )
        },
    )
    assert upload.status_code == 201, upload.text
    book_id: str = upload.json()["id"]
    attach = client.post(f"/api/system-profiles/{profile_id}/sourcebooks/{book_id}")
    assert attach.status_code == 200, attach.text
    return book_id


def test_session_synthesis_includes_sourcebook_and_rail_context(tmp_path: Path) -> None:
    client, fake_llm = _make_app_with_fake_llm(tmp_path, tokens=["recap draft"])
    _create_campaign(client)
    rulebook_id = _attach_rulebook(client)
    client.patch("/api/campaigns/ironlands", json={"rulebook_ids": [rulebook_id]})
    client.post(
        "/api/campaigns/ironlands/adventure-rail",
        json={
            "title": "The Sunless Citadel Rail",
            "rail_state": "on-rail",
            "beats": [
                {"title": "Enter the Citadel", "status": "pending", "section_reference": "act1"}
            ],
            "section_references": ["act1"],
        },
    )
    session_resp = client.post(
        "/api/campaigns/ironlands/sessions",
        json={
            "title": "Session 1",
            "prep": "prep",
            "play_log": "log",
            "recap": "recap",
            "dm_only_notes": "",
        },
    )
    session_slug = session_resp.json()["slug"]

    resp = client.post(
        f"/api/campaigns/ironlands/sessions/{session_slug}/synthesize",
        json={"target": "recap"},
    )
    assert resp.status_code == 200, resp.text
    assert len(fake_llm.calls) == 1
    messages = str(fake_llm.calls[0].messages)
    # Attached sourcebook chunk content and filename attribution reach the DM-facing synthesis prompt.
    assert "Source: srd.md" in messages
    assert "Source: source" not in messages
    assert "contested Strength (Athletics) check" in messages
    # Adventure rail baseline context reaches the prompt.
    assert "The Sunless Citadel Rail" in messages
    assert "Enter the Citadel" in messages
    assert "act1" in messages


def test_generate_next_session_includes_sourcebook_and_rail_context(tmp_path: Path) -> None:
    client, fake_llm = _make_app_with_fake_llm(tmp_path, tokens=["next prep draft"])
    _create_campaign(client)
    rulebook_id = _attach_rulebook(client)
    client.patch("/api/campaigns/ironlands", json={"rulebook_ids": [rulebook_id]})
    client.post(
        "/api/campaigns/ironlands/adventure-rail",
        json={
            "title": "Rail",
            "rail_state": "tangent",
            "beats": [{"title": "The Hook", "status": "resolved"}],
            "section_references": ["prologue"],
        },
    )
    session_resp = client.post(
        "/api/campaigns/ironlands/sessions",
        json={
            "title": "Session 1",
            "session_number": 1,
            "prep": "prep",
            "play_log": "log",
            "recap": "recap",
            "dm_only_notes": "",
        },
    )
    session_slug = session_resp.json()["slug"]

    resp = client.post(
        "/api/campaigns/ironlands/sessions/generate-next-session",
        json={"previous_session_slug": session_slug},
    )
    assert resp.status_code == 201, resp.text
    assert len(fake_llm.calls) == 1
    messages = str(fake_llm.calls[0].messages)
    assert "contested Strength (Athletics) check" in messages
    assert "Rail" in messages
    assert "The Hook" in messages
    assert "prologue" in messages


def test_synthesis_without_rail_or_rulebooks_still_works(tmp_path: Path) -> None:
    client, fake_llm = _make_app_with_fake_llm(tmp_path, tokens=["draft"])
    _create_campaign(client)
    session_resp = client.post(
        "/api/campaigns/ironlands/sessions",
        json={
            "title": "Session 1",
            "prep": "prep",
            "play_log": "log",
            "recap": "recap",
            "dm_only_notes": "",
        },
    )
    session_slug = session_resp.json()["slug"]

    resp = client.post(
        f"/api/campaigns/ironlands/sessions/{session_slug}/synthesize",
        json={"target": "recap"},
    )
    assert resp.status_code == 200, resp.text
    assert len(fake_llm.calls) == 1


def test_session_synthesis_caps_sourcebook_chunks(tmp_path: Path) -> None:
    """DM synthesis prompts receive at most a bounded number of sourcebook chunks."""
    client, fake_llm = _make_app_with_fake_llm(tmp_path, tokens=["recap draft"])
    _create_campaign(client)
    # Generate 20 distinct paragraphs large enough to produce >= 20 chunks.
    paragraphs = [f"# Section {i}\nMARKER_{i:02d} " + ("lore " * 150) for i in range(20)]
    upload = client.post(
        "/api/sourcebooks",
        files={
            "file": (
                "big-book.md",
                "\n\n".join(paragraphs).encode("utf-8"),
                "text/markdown",
            )
        },
    )
    assert upload.status_code == 201, upload.text
    rulebook_id = upload.json()["id"]
    client.patch("/api/campaigns/ironlands", json={"rulebook_ids": [rulebook_id]})

    session_resp = client.post(
        "/api/campaigns/ironlands/sessions",
        json={
            "title": "Session 1",
            "prep": "prep",
            "play_log": "log",
            "recap": "recap",
            "dm_only_notes": "",
        },
    )
    session_slug = session_resp.json()["slug"]

    resp = client.post(
        f"/api/campaigns/ironlands/sessions/{session_slug}/synthesize",
        json={"target": "recap"},
    )
    assert resp.status_code == 200, resp.text
    assert len(fake_llm.calls) == 1
    messages = str(fake_llm.calls[0].messages)
    assert "MARKER_00" in messages
    assert "MARKER_19" not in messages


def test_tangent_cycle_snapshots_and_restores_rail_and_paused_beats(tmp_path: Path) -> None:
    """Switching to tangent snapshots the pre-tangent rail; re-converging to on-rail restores it."""
    client = _make_client(tmp_path)
    _create_campaign(client)

    original_beats = [
        {"title": "Arrive at Oakhurst", "status": "completed", "section_reference": "ch1"},
        {"title": "Enter the Ravine", "status": "paused", "section_reference": "ch2"},
        {"title": "Confront Belak", "status": "pending", "section_reference": "ch4"},
    ]
    create = client.post(
        "/api/campaigns/ironlands/adventure-rail",
        json={
            "title": "The Sunless Citadel",
            "rail_state": "on-rail",
            "beats": original_beats,
            "section_references": ["ch1", "ch2", "ch4"],
        },
    )
    assert create.status_code == 201, create.text
    assert create.json()["pre_tangent_snapshot"] is None

    # Transition on-rail -> tangent: original rail is snapshotted, active rail shows tangent
    to_tangent = client.put(
        "/api/campaigns/ironlands/adventure-rail",
        json={
            "title": "Smuggler's Cove Tangent",
            "rail_state": "tangent",
            "beats": [{"title": "Track the smugglers", "status": "in_progress"}],
            "section_references": ["tangent-1"],
        },
    )
    assert to_tangent.status_code == 200, to_tangent.text
    tangent_rail = to_tangent.json()
    assert tangent_rail["rail_state"] == "tangent"
    assert tangent_rail["title"] == "Smuggler's Cove Tangent"
    assert tangent_rail["beats"] == [
        {"title": "Track the smugglers", "status": "in_progress", "section_reference": None}
    ]
    assert tangent_rail["pre_tangent_snapshot"] == {
        "title": "The Sunless Citadel",
        "beats": original_beats,
        "section_references": ["ch1", "ch2", "ch4"],
    }

    # Verify snapshot persists on disk across GET
    fetched = client.get("/api/campaigns/ironlands/adventure-rail")
    assert fetched.status_code == 200
    assert fetched.json()["pre_tangent_snapshot"] == tangent_rail["pre_tangent_snapshot"]

    # Intermediate updates during tangent / re-converging must NOT overwrite the snapshot
    reconverging = client.put(
        "/api/campaigns/ironlands/adventure-rail",
        json={
            "title": "Returning from the Cove",
            "rail_state": "re-converging",
            "beats": [
                {"title": "Track the smugglers", "status": "completed"},
                {"title": "Find map back to Oakhurst", "status": "in_progress"},
            ],
            "section_references": ["tangent-2"],
        },
    )
    assert reconverging.status_code == 200, reconverging.text
    assert reconverging.json()["rail_state"] == "re-converging"
    assert reconverging.json()["pre_tangent_snapshot"] == {
        "title": "The Sunless Citadel",
        "beats": original_beats,
        "section_references": ["ch1", "ch2", "ch4"],
    }

    # Transition re-converging -> on-rail: restores original rail + paused beats, clears snapshot
    restored = client.put(
        "/api/campaigns/ironlands/adventure-rail",
        json={
            "title": "Returning from the Cove",
            "rail_state": "on-rail",
            "beats": [],
            "section_references": [],
        },
    )
    assert restored.status_code == 200, restored.text
    restored_rail = restored.json()
    assert restored_rail["rail_state"] == "on-rail"
    assert restored_rail["title"] == "The Sunless Citadel"
    assert restored_rail["beats"] == original_beats
    assert restored_rail["section_references"] == ["ch1", "ch2", "ch4"]
    assert restored_rail["pre_tangent_snapshot"] is None

    # Verify restored state persists on disk
    final_get = client.get("/api/campaigns/ironlands/adventure-rail")
    assert final_get.status_code == 200
    assert final_get.json()["beats"] == original_beats
    assert final_get.json()["pre_tangent_snapshot"] is None
