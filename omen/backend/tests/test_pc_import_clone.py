"""Tests for PC sheet import and cross-campaign cloning endpoints."""

from fastapi.testclient import TestClient

from omen.main import create_app


def _make_client(tmp_path) -> TestClient:
    return TestClient(create_app(workspace_dir=tmp_path))


def _create_campaign(client: TestClient, name: str, system_profile: str = "dnd5e") -> str:
    resp = client.post(
        "/api/campaigns",
        json={"name": name, "system_profile": system_profile},
    )
    assert resp.status_code == 201
    return resp.json()["slug"]


def test_import_pc_json_and_markdown_success(tmp_path):
    client = _make_client(tmp_path)
    slug = _create_campaign(client, "Ashen Vale", "dnd5e")

    json_resp = client.post(
        f"/api/campaigns/{slug}/pcs/import",
        json={
            "filename": "lyra.json",
            "content": '{"name": "Lyra", "level": 3, "hp_max": 24, "system_profile": "mork_borg"}',
        },
    )
    assert json_resp.status_code == 201
    body = json_resp.json()
    assert body["pc"]["name"] == "Lyra"
    assert body["profile_mismatch"] is True
    assert body["source_profile"] == "mork_borg"
    assert body["target_profile"] == "dnd5e"

    md_resp = client.post(
        f"/api/campaigns/{slug}/pcs/import",
        json={
            "filename": "torin.md",
            "content": "---\nname: Torin\nlevel: 2\nsystem_profile: dnd5e\n---\nShieldbearer.",
        },
    )
    assert md_resp.status_code == 201
    md_body = md_resp.json()
    assert md_body["pc"]["name"] == "Torin"
    assert md_body["profile_mismatch"] is False


def test_import_pc_validation_failure_and_not_found(tmp_path):
    client = _make_client(tmp_path)
    slug = _create_campaign(client, "Ashen Vale")

    bad_json = client.post(
        f"/api/campaigns/{slug}/pcs/import",
        json={"filename": "broken.json", "content": "{not valid json"},
    )
    assert bad_json.status_code == 422

    bad_type = client.post(
        f"/api/campaigns/{slug}/pcs/import",
        json={"filename": "bad.json", "content": '{"name": "Vex", "level": "not-an-int"}'},
    )
    assert bad_type.status_code == 422

    missing_campaign = client.post(
        "/api/campaigns/does-not-exist/pcs/import",
        json={"filename": "lyra.json", "content": '{"name": "Lyra"}'},
    )
    assert missing_campaign.status_code == 404


def test_clone_pc_success_mismatch_and_not_found(tmp_path):
    client = _make_client(tmp_path)
    src_slug = _create_campaign(client, "Old World", "generic")
    dst_slug = _create_campaign(client, "New World", "dnd5e")

    pc_resp = client.post(
        f"/api/campaigns/{src_slug}/pcs",
        json={"name": "Kael", "level": 4, "hp_max": 30, "hp_current": 30},
    )
    assert pc_resp.status_code == 201
    pc_slug = pc_resp.json()["slug"]

    clone_resp = client.post(
        f"/api/campaigns/{dst_slug}/pcs/clone",
        json={"source_campaign_slug": src_slug, "source_pc_slug": pc_slug},
    )
    assert clone_resp.status_code == 201
    data = clone_resp.json()
    assert data["pc"]["name"] == "Kael"
    assert data["profile_mismatch"] is True
    assert data["source_profile"] == "generic"
    assert data["target_profile"] == "dnd5e"

    not_found = client.post(
        f"/api/campaigns/{dst_slug}/pcs/clone",
        json={"source_campaign_slug": src_slug, "source_pc_slug": "missing-pc"},
    )
    assert not_found.status_code == 404

    invalid = client.post(
        f"/api/campaigns/{dst_slug}/pcs/clone",
        json={"source_campaign_slug": "", "source_pc_slug": pc_slug},
    )
    assert invalid.status_code == 422
