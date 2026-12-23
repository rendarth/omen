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
    assert generic["resolved_theme"]["--bg-canvas"] == "#16181f"
    assert generic["resolved_theme"]["--accent-primary"] == "#8a6c3c"
    assert generic["resolved_theme"]["--radius-md"] == "8px"
    assert generic["resolved_theme"]["--chrome-bg"] == "#1e2231"
    assert generic["resolved_theme"]["--stat-rule"] == "#5b160c"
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


def test_builtin_system_profiles_expose_mechanical_extensions(
    client: TestClient,
) -> None:
    response = client.get("/api/system-profiles")
    assert response.status_code == 200
    by_id = {p["id"]: p for p in response.json()}

    for profile_id in ("generic", "dnd5e", "mork-borg", "cy-borg"):
        profile = by_id[profile_id]
        assert isinstance(profile["stat_schema"], list)
        assert len(profile["stat_schema"]) > 0
        assert isinstance(profile["roll_tables"], list)
        assert len(profile["roll_tables"]) > 0
        assert isinstance(profile["social_difficulty"], list)
        assert len(profile["social_difficulty"]) > 0
        assert profile["encounter_balance"] is not None
        assert set(profile["encounter_balance"]["tiers"].keys()) >= {
            "easy",
            "medium",
            "hard",
            "deadly",
        }
        assert isinstance(profile["starter_bestiary"], list)
        assert len(profile["starter_bestiary"]) > 0

    dnd5e = by_id["dnd5e"]
    dnd5e_keys = {field["key"] for field in dnd5e["stat_schema"]}
    assert {"str", "dex", "con", "int", "wis", "cha", "hp_max", "ac"} <= dnd5e_keys
    assert any(entry["id"] == "goblin" for entry in dnd5e["starter_bestiary"])

    mork_borg = by_id["mork-borg"]
    mb_keys = {field["key"] for field in mork_borg["stat_schema"]}
    assert {"agility", "presence", "strength", "toughness", "hp_max"} <= mb_keys

    cy_borg = by_id["cy-borg"]
    cb_keys = {field["key"] for field in cy_borg["stat_schema"]}
    assert {"agility", "knowledge", "presence", "strength", "toughness", "hp_max"} <= cb_keys


def test_switch_system_profile_preserves_and_reads_entities_with_other_schema_fields(
    client: TestClient, workspace_dir: Path
) -> None:
    client.post("/api/campaigns", json={"name": "Cross System", "description": "Test."})
    client.patch(
        "/api/campaigns/cross-system/system-profile",
        json={"system_profile": "dnd5e", "confirmed": True},
    )

    # Create an NPC and add D&D 5e-specific frontmatter fields
    create_resp = client.post(
        "/api/campaigns/cross-system/npcs",
        json={
            "name": "Ser Aldric",
            "role": "Knight",
            "markdown": "# Ser Aldric\nSworn to the crown.\n",
        },
    )
    assert create_resp.status_code == 201
    npc_slug = create_resp.json()["slug"]
    npc_file = workspace_dir / "cross-system" / "npcs" / f"{npc_slug}.md"
    original_text = npc_file.read_text(encoding="utf-8")
    # Inject D&D 5e schema fields into frontmatter
    patched_text = original_text.replace(
        "role: Knight\n",
        "role: Knight\nstr: 18\nac: 17\n",
        1,
    )
    npc_file.write_text(patched_text, encoding="utf-8")

    # Switch to Mörk Borg (different stat_schema)
    switch_resp = client.patch(
        "/api/campaigns/cross-system/system-profile",
        json={"system_profile": "mork-borg", "confirmed": True},
    )
    assert switch_resp.status_code == 200

    # NPC remains readable and editable without crashing
    get_resp = client.get(f"/api/campaigns/cross-system/npcs/{npc_slug}")
    assert get_resp.status_code == 200
    assert get_resp.json()["name"] == "Ser Aldric"

    put_resp = client.put(
        f"/api/campaigns/cross-system/npcs/{npc_slug}",
        json={
            "name": "Ser Aldric",
            "role": "Fallen Knight",
            "markdown": "# Ser Aldric\nNow wandering the Dying Lands.\n",
        },
    )
    assert put_resp.status_code == 200
    assert put_resp.json()["role"] == "Fallen Knight"


def test_system_profiles_expose_ruleset_flavored_synthesis_agents_and_defaults(
    client: TestClient,
) -> None:
    response = client.get("/api/system-profiles")
    assert response.status_code == 200
    profiles = response.json()
    expected_roles = {"session_synthesis", "hook_synthesis", "quest_thread_builder"}

    names_by_profile: dict[str, set[str]] = {}
    for profile in profiles:
        agents = profile["synthesis_agents"]
        defaults = profile["default_synthesis_agents"]
        assert len(agents) >= 3
        agent_ids = set()
        for agent in agents:
            assert agent["id"].strip()
            assert agent["name"].strip()
            assert agent["description"].strip()
            assert agent["prompt_style"].strip()
            assert "model_override" in agent
            agent_ids.add(agent["id"])

        assert set(defaults.keys()) == expected_roles
        for role, agent_id in defaults.items():
            assert agent_id in agent_ids, f"{profile['id']} default for {role} missing"

        names_by_profile[profile["id"]] = {a["name"] for a in agents}

    # Ruleset-flavored personas are distinct across profiles
    assert names_by_profile["dnd5e"].isdisjoint(names_by_profile["mork-borg"])
    assert names_by_profile["dnd5e"].isdisjoint(names_by_profile["cy-borg"])
