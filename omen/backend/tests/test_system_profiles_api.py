from pathlib import Path

from fastapi.testclient import TestClient


def test_list_system_profiles_returns_builtin_profiles_with_resolved_themes(
    client: TestClient,
) -> None:
    response = client.get("/api/system-profiles")
    assert response.status_code == 200
    profiles = response.json()
    ids = [p["id"] for p in profiles]
    assert "generic" in ids
    assert "dnd5e" in ids
    assert "mork-borg" in ids
    assert "cy-borg" in ids

    by_id = {p["id"]: p for p in profiles}
    generic = by_id["generic"]
    assert generic["theme_overrides"] == {}
    assert generic["resolved_theme"]["--bg-canvas"] == "#111110"
    assert generic["resolved_theme"]["--accent-primary"] == "#c98a3a"
    assert generic["resolved_theme"]["--radius-md"] == "4px"
    assert "--font-display" in generic["resolved_theme"]
    assert "--spoiler-dm-border" in generic["resolved_theme"]
    assert "--spoiler-npc-border" in generic["resolved_theme"]
    assert "--danger-subtle" in generic["resolved_theme"]
    assert "--bg-scrim" in generic["resolved_theme"]

    mork_borg = by_id["mork-borg"]
    assert mork_borg["theme_overrides"] != {}
    assert (
        mork_borg["resolved_theme"]["--accent-primary"]
        == mork_borg["theme_overrides"]["--accent-primary"]
    )
    assert "--danger-subtle" in mork_borg["theme_overrides"]
    assert mork_borg["resolved_theme"]["--radius-sm"] == "0px"
    assert mork_borg["resolved_theme"]["--radius-md"] == "0px"

    dnd5e = by_id["dnd5e"]
    assert "--danger-subtle" in dnd5e["theme_overrides"]
    # Falls back to base theme for tokens not overridden (e.g. --font-display)
    assert dnd5e["resolved_theme"]["--font-display"] == generic["resolved_theme"]["--font-display"]

    cy_borg = by_id["cy-borg"]
    assert "--danger-subtle" in cy_borg["theme_overrides"]


def test_system_profiles_expose_polarity_defaulting_to_dark(
    client: TestClient,
) -> None:
    response = client.get("/api/system-profiles")
    assert response.status_code == 200
    for profile in response.json():
        assert "polarity" in profile
        assert profile["polarity"] == "dark"


def test_get_system_profile_by_id_and_404_for_unknown(client: TestClient) -> None:
    response = client.get("/api/system-profiles/cy-borg")
    assert response.status_code == 200
    profile = response.json()
    assert profile["id"] == "cy-borg"
    assert profile["name"] == "Cy_Borg"
    assert "tone" in profile
    assert "terminology" in profile
    assert "templates" in profile
    assert "--accent-primary" in profile["theme_overrides"]

    missing = client.get("/api/system-profiles/nonexistent")
    assert missing.status_code == 404


def test_switch_system_profile_rejects_unconfirmed_request(
    client: TestClient,
) -> None:
    client.post("/api/campaigns", json={"name": "Ashen Vale", "description": "Grim world."})

    # Explicit confirmed=False
    resp_false = client.patch(
        "/api/campaigns/ashen-vale/system-profile",
        json={"system_profile": "mork-borg", "confirmed": False},
    )
    assert resp_false.status_code == 400

    # Omitted confirmed flag
    resp_missing = client.patch(
        "/api/campaigns/ashen-vale/system-profile",
        json={"system_profile": "mork-borg"},
    )
    assert resp_missing.status_code == 400

    # Campaign remains on original profile
    detail = client.get("/api/campaigns/ashen-vale").json()
    assert detail["system_profile"] == "generic"


def test_switch_system_profile_confirmed_updates_profile_and_preserves_markdown_files(
    client: TestClient, workspace_dir: Path
) -> None:
    client.post(
        "/api/campaigns",
        json={"name": "Ashen Vale", "description": "A dying kingdom under ash."},
    )
    campaign_dir = workspace_dir / "ashen-vale"
    session_file = campaign_dir / "sessions" / "001-intro.md"
    npc_file = campaign_dir / "npcs" / "vorn.md"
    plot_file = campaign_dir / "plot-threads" / "crown.md"

    session_content = "# Session 1\nThe ash began to fall.\n"
    npc_content = "# Vorn\n<!-- dm-only: secretly a lich -->\n"
    plot_content = "# The Sunken Crown\nActive tensions.\n"

    session_file.write_text(session_content, encoding="utf-8")
    npc_file.write_text(npc_content, encoding="utf-8")
    plot_file.write_text(plot_content, encoding="utf-8")

    resp = client.patch(
        "/api/campaigns/ashen-vale/system-profile",
        json={"system_profile": "mork-borg", "confirmed": True},
    )
    assert resp.status_code == 200
    updated = resp.json()
    assert updated["system_profile"] == "mork-borg"
    assert updated["name"] == "Ashen Vale"
    assert "A dying kingdom under ash." in updated["markdown"]

    # Subsequent GET reflects the new System Profile
    fetched = client.get("/api/campaigns/ashen-vale").json()
    assert fetched["system_profile"] == "mork-borg"

    # All existing Markdown files are completely untouched
    assert session_file.read_text(encoding="utf-8") == session_content
    assert npc_file.read_text(encoding="utf-8") == npc_content
    assert plot_file.read_text(encoding="utf-8") == plot_content


def test_switch_system_profile_returns_404_for_unknown_campaign_or_profile(
    client: TestClient,
) -> None:
    client.post("/api/campaigns", json={"name": "Ashen Vale"})

    unknown_campaign = client.patch(
        "/api/campaigns/no-such-campaign/system-profile",
        json={"system_profile": "dnd5e", "confirmed": True},
    )
    assert unknown_campaign.status_code == 404

    unknown_profile = client.patch(
        "/api/campaigns/ashen-vale/system-profile",
        json={"system_profile": "unknown-ruleset", "confirmed": True},
    )
    assert unknown_profile.status_code == 404
