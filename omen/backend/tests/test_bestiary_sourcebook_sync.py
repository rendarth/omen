from pathlib import Path

from fastapi.testclient import TestClient

from omen.main import create_app


def test_upload_sourcebook_parses_and_populates_bestiary(tmp_path: Path) -> None:
    app = create_app(workspace_dir=tmp_path)
    client = TestClient(app)

    create_resp = client.post("/api/campaigns", json={"name": "Ashen Vale"})
    assert create_resp.status_code == 201
    slug = create_resp.json()["slug"]

    md_content = (
        b"# Bone Stalker\n"
        b"Large undead\n"
        b"Armor Class: 16\n"
        b"Hit Points: 68\n"
        b"Challenge: 4\n"
        b"## Attacks\n"
        b"- Scythe Claw: +6 to hit, 2d8+4 slashing\n"
        b"\n"
        b"# Bog Imp\n"
        b"Small fiend\n"
        b"AC: 13\n"
        b"HP: 14\n"
        b"CR: 1/2\n"
        b"- Venom Dart: +4 to hit, 1d6+2 piercing\n"
    )

    upload_resp = client.post(
        "/api/sourcebooks",
        files={"file": ("monster_compendium.md", md_content, "text/markdown")},
        data={"tags": ["Bestiary"], "campaign_slug": slug},
    )
    assert upload_resp.status_code == 201
    summary = upload_resp.json()
    assert summary["bestiary_entries_synced"] == 2
    assert summary["parse_warning"] is None

    bestiary_resp = client.get(f"/api/campaigns/{slug}/bestiary")
    assert bestiary_resp.status_code == 200
    entries = {e["name"]: e for e in bestiary_resp.json()}
    assert "Bone Stalker" in entries
    assert entries["Bone Stalker"]["defense"] == 16
    assert entries["Bone Stalker"]["max_hp"] == 68
    assert entries["Bone Stalker"]["threat_value"] == 4.0
    assert "Bog Imp" in entries
    assert entries["Bog Imp"]["defense"] == 13
    assert entries["Bog Imp"]["max_hp"] == 14
    assert entries["Bog Imp"]["threat_value"] == 0.5


def test_upload_bestiary_sourcebook_with_no_stat_blocks_returns_parse_warning(
    tmp_path: Path,
) -> None:
    app = create_app(workspace_dir=tmp_path)
    client = TestClient(app)

    create_resp = client.post("/api/campaigns", json={"name": "Ashen Vale"})
    slug = create_resp.json()["slug"]

    md_content = b"# Lore Chapter\n\nJust narrative flavor text with no stats.\n"
    upload_resp = client.post(
        "/api/sourcebooks",
        files={"file": ("lore_only.md", md_content, "text/markdown")},
        data={"tags": ["Bestiary"], "campaign_slug": slug},
    )
    assert upload_resp.status_code == 201
    summary = upload_resp.json()
    assert summary["bestiary_entries_synced"] == 0
    assert summary["parse_warning"] is not None
    assert "No monster stat blocks" in summary["parse_warning"]
