from pathlib import Path
import yaml
from fastapi.testclient import TestClient


def test_health_endpoint_returns_ok(client: TestClient) -> None:
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_list_campaigns_returns_empty_list_on_fresh_workspace(client: TestClient) -> None:
    response = client.get("/api/campaigns")
    assert response.status_code == 200
    assert response.json() == []


def test_create_campaign_persists_markdown_and_directories_on_disk(
    client: TestClient, workspace_dir: Path
) -> None:
    response = client.post(
        "/api/campaigns",
        json={
            "name": "Curse of the Sunken Crown",
            "description": "A maritime dark-fantasy campaign.",
        },
    )
    assert response.status_code == 201
    data = response.json()
    assert data["slug"] == "curse-of-the-sunken-crown"
    assert data["name"] == "Curse of the Sunken Crown"
    assert data["description"] == "A maritime dark-fantasy campaign."
    assert data["system_profile"] == "generic"
    assert "created_at" in data

    campaign_dir = workspace_dir / "curse-of-the-sunken-crown"
    campaign_md = campaign_dir / "campaign.md"
    assert campaign_md.is_file()
    assert (campaign_dir / "sessions").is_dir()
    assert (campaign_dir / "npcs").is_dir()
    assert (campaign_dir / "plot-threads").is_dir()

    raw = campaign_md.read_text(encoding="utf-8")
    assert raw.startswith("---\n")
    _, frontmatter_text, body = raw.split("---", 2)
    meta = yaml.safe_load(frontmatter_text)
    assert meta["name"] == "Curse of the Sunken Crown"
    assert meta["slug"] == "curse-of-the-sunken-crown"
    assert meta["system_profile"] == "generic"
    assert "A maritime dark-fantasy campaign." in body


def test_list_and_retrieve_created_campaigns(client: TestClient) -> None:
    client.post(
        "/api/campaigns",
        json={"name": "Ashes of Ironhold", "description": "Grimdark siege."},
    )
    client.post(
        "/api/campaigns",
        json={"name": "Neon Rain", "description": "Cyberpunk heist."},
    )

    list_resp = client.get("/api/campaigns")
    assert list_resp.status_code == 200
    slugs = [c["slug"] for c in list_resp.json()]
    assert slugs == ["ashes-of-ironhold", "neon-rain"]

    detail_resp = client.get("/api/campaigns/ashes-of-ironhold")
    assert detail_resp.status_code == 200
    detail = detail_resp.json()
    assert detail["name"] == "Ashes of Ironhold"
    assert detail["system_profile"] == "generic"
    assert detail["markdown"].startswith("---\n")
    assert "name: Ashes of Ironhold" in detail["markdown"]
    assert "Grimdark siege." in detail["markdown"]


def test_get_unknown_campaign_returns_404(client: TestClient) -> None:
    response = client.get("/api/campaigns/does-not-exist")
    assert response.status_code == 404


def test_create_duplicate_campaign_returns_409(client: TestClient) -> None:
    first = client.post("/api/campaigns", json={"name": "Sunken Crown"})
    assert first.status_code == 201
    second = client.post("/api/campaigns", json={"name": "Sunken Crown"})
    assert second.status_code == 409


def test_create_campaign_with_blank_name_returns_422(client: TestClient) -> None:
    response = client.post("/api/campaigns", json={"name": "   "})
    assert response.status_code == 422


