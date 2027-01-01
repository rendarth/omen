from pathlib import Path

from fastapi.testclient import TestClient

from omen.main import create_app


def _make_client(tmp_path: Path, rolls: list[int] | None = None) -> TestClient:
    seq = iter(rolls or [3] * 100)

    def deterministic_rng(sides: int) -> int:
        val = next(seq, 1)
        return max(1, min(sides, val))

    app = create_app(workspace_dir=tmp_path, dice_rng=deterministic_rng)
    return TestClient(app)


def _create_campaign(client: TestClient, system_profile_id: str = "generic") -> str:
    resp = client.post(
        "/api/campaigns",
        json={"name": "Ad-Hoc Test", "system_profile_id": system_profile_id},
    )
    assert resp.status_code == 201
    return resp.json()["slug"]


def test_roll_adhoc_npc_returns_ephemeral_stats_and_traits_without_persisting(
    tmp_path: Path,
) -> None:
    # generic profile stat_schema:
    # body: 3d6 -> 4+4+4 = 12
    # mind: 3d6 -> 2+2+2 = 6
    # spirit: 3d6 -> 5+5+5 = 15
    # hp_max: 2d6+4 -> 3+3+4 = 10
    # defense: default 10 (no roll_expression)
    # npc_trait (1d6): 3 -> "Soft-spoken and calculating"
    rolls = [4, 4, 4, 2, 2, 2, 5, 5, 5, 3, 3, 3]
    client = _make_client(tmp_path, rolls)
    slug = _create_campaign(client, system_profile_id="generic")

    resp = client.post(
        f"/api/campaigns/{slug}/adhoc/character",
        json={"kind": "npc", "name": "Dockhand Mirek"},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["kind"] == "npc"
    assert data["name"] == "Dockhand Mirek"
    assert data["system_profile_id"] == "generic"
    assert data["stats"]["body"] == 12
    assert data["stats"]["mind"] == 6
    assert data["stats"]["spirit"] == 15
    assert data["stats"]["hp_max"] == 10
    assert data["stats"]["defense"] == 10
    assert data["hp_max"] == 10
    assert data["hp_current"] == 10
    assert data["traits"] == ["Soft-spoken and calculating"]
    assert data["statuses"] == []

    # Ephemeral: must NOT write to disk as a persisted NPC or PC
    assert client.get(f"/api/campaigns/{slug}/npcs").json() == []
    assert client.get(f"/api/campaigns/{slug}/pcs").json() == []


def test_roll_adhoc_table_evaluates_named_profile_table_and_handles_missing_key(
    tmp_path: Path,
) -> None:
    # generic reaction table (2d6): 5 + 6 = 11 -> "Helpful"
    client = _make_client(tmp_path, [5, 6])
    slug = _create_campaign(client, system_profile_id="generic")

    resp = client.post(
        f"/api/campaigns/{slug}/adhoc/table",
        json={"table_key": "reaction"},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["table_id"] == "reaction"
    assert data["table_name"] == "NPC Reaction"
    assert data["category"] == "outcome"
    assert data["total"] == 11
    assert data["result"] == "Helpful"
    assert data["effect"] == "Enthusiastic ally; offers aid."

    missing = client.post(
        f"/api/campaigns/{slug}/adhoc/table",
        json={"table_key": "nonexistent_table"},
    )
    assert missing.status_code == 404


def test_promote_adhoc_pc_persists_campaign_pc_markdown(tmp_path: Path) -> None:
    client = _make_client(tmp_path, [4] * 30)
    slug = _create_campaign(client, system_profile_id="generic")

    resp = client.post(
        f"/api/campaigns/{slug}/adhoc/promote",
        json={
            "kind": "pc",
            "name": "Kaelen the Bold",
            "hp_current": 8,
            "hp_max": 12,
            "stats": {"body": 14, "mind": 10, "spirit": 12, "defense": 11},
            "traits": ["Weary but fiercely loyal"],
            "statuses": ["Winded"],
            "notes": "Recruited at the docks.",
        },
    )
    assert resp.status_code == 201
    promoted = resp.json()
    assert promoted["kind"] == "pc"
    assert promoted["slug"] == "kaelen-the-bold"
    assert promoted["pc"]["hp_current"] == 8
    assert promoted["pc"]["hp_max"] == 12
    assert promoted["pc"]["stats"]["body"] == 14
    assert promoted["pc"]["statuses"] == ["Winded"]

    # Verify persisted via standard PC endpoint
    fetched = client.get(f"/api/campaigns/{slug}/pcs/kaelen-the-bold")
    assert fetched.status_code == 200
    assert fetched.json()["name"] == "Kaelen the Bold"
    assert "Weary but fiercely loyal" in fetched.json()["notes"]


def test_promote_adhoc_npc_persists_campaign_npc_markdown(tmp_path: Path) -> None:
    client = _make_client(tmp_path, [3] * 30)
    slug = _create_campaign(client, system_profile_id="generic")

    resp = client.post(
        f"/api/campaigns/{slug}/adhoc/promote",
        json={
            "kind": "npc",
            "name": "Dockhand Mirek",
            "role": "Harbor informant",
            "hp_current": 7,
            "hp_max": 10,
            "stats": {"body": 12, "mind": 9, "spirit": 11},
            "traits": ["Soft-spoken and calculating"],
            "statuses": ["Suspicious"],
            "notes": "Knows the smuggler's schedule.",
        },
    )
    assert resp.status_code == 201
    promoted = resp.json()
    assert promoted["kind"] == "npc"
    assert promoted["slug"] == "dockhand-mirek"
    assert promoted["npc"]["role"] == "Harbor informant"

    # Verify persisted via standard NPC endpoint
    fetched = client.get(f"/api/campaigns/{slug}/npcs/dockhand-mirek")
    assert fetched.status_code == 200
    body = fetched.json()
    assert body["name"] == "Dockhand Mirek"
    assert "Soft-spoken and calculating" in body["dm_only_notes"]
    assert "HP: 7/10" in body["dm_only_notes"]


def test_adhoc_routes_unknown_campaign_return_404(tmp_path: Path) -> None:
    client = TestClient(create_app(workspace_dir=tmp_path))
    char_resp = client.post(
        "/api/campaigns/does-not-exist/adhoc/character",
        json={"kind": "npc"},
    )
    assert char_resp.status_code == 404

    promote_resp = client.post(
        "/api/campaigns/does-not-exist/adhoc/promote",
        json={"kind": "npc", "name": "Ghost"},
    )
    assert promote_resp.status_code == 404


def test_adhoc_routes_invalid_payload_return_422(tmp_path: Path) -> None:
    client = TestClient(create_app(workspace_dir=tmp_path))
    created = client.post(
        "/api/campaigns",
        json={"name": "AdHoc Validation", "system_profile": "generic"},
    )
    slug = created.json()["slug"]

    bad_char = client.post(
        f"/api/campaigns/{slug}/adhoc/character",
        json={"kind": "monster"},
    )
    assert bad_char.status_code == 422

    bad_promote = client.post(
        f"/api/campaigns/{slug}/adhoc/promote",
        json={"kind": "pc", "name": "   "},
    )
    assert bad_promote.status_code == 422
