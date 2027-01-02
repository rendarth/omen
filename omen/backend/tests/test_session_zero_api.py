from pathlib import Path

from fastapi.testclient import TestClient

from omen.main import create_app
from tests.fakes import FakeLLMProvider


def _snapshot_files(root: Path) -> dict[Path, bytes]:
    return {p: p.read_bytes() for p in sorted(root.rglob("*")) if p.is_file()}


def _create_campaign(client: TestClient, **extra: object) -> str:
    payload: dict[str, object] = {
        "name": "Shattered Crown",
        "system_profile": "dnd5e",
        "description": "A gothic frontier town haunted by a sunken cathedral.",
        **extra,
    }
    resp = client.post("/api/campaigns", json=payload)
    assert resp.status_code == 201, resp.text
    return str(resp.json()["slug"])


def test_session_zero_hooks_returns_draft_without_writing_to_disk(
    workspace_dir: Path,
) -> None:
    fake_llm = FakeLLMProvider(tokens=["## Adventure Hooks\n", "- The bell tolls at midnight."])
    app = create_app(workspace_dir=workspace_dir, llm_provider=fake_llm)
    client = TestClient(app)
    slug = _create_campaign(client)

    before = _snapshot_files(workspace_dir)

    resp = client.post(
        f"/api/campaigns/{slug}/session-zero/hooks",
        json={"prompt": "Focus on urban intrigue and missing relics."},
    )

    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["content"] == "## Adventure Hooks\n- The bell tolls at midnight."
    assert body["model"]
    assert body["agent_id"] == "tavern-bard"
    assert len(fake_llm.calls) == 1
    system_msg = fake_llm.calls[0].messages[0]["content"]
    user_msg = fake_llm.calls[0].messages[1]["content"]
    assert "Shattered Crown" in system_msg
    assert "Focus on urban intrigue and missing relics." in user_msg
    assert _snapshot_files(workspace_dir) == before


def test_session_zero_hooks_tone_precedence_and_agent_override(
    workspace_dir: Path,
) -> None:
    fake_llm = FakeLLMProvider(tokens=["Hook draft"])
    app = create_app(workspace_dir=workspace_dir, llm_provider=fake_llm)
    client = TestClient(app)
    slug = _create_campaign(
        client,
        default_tone={"tags": ["grimdark"], "vibe_note": "Rain-soaked cobblestones."},
    )

    # 1. Campaign default_tone applies when neither Session 0 nor request overrides tone
    resp = client.post(f"/api/campaigns/{slug}/session-zero/hooks", json={})
    assert resp.status_code == 200, resp.text
    assert "grimdark" in fake_llm.calls[-1].messages[0]["content"]
    assert "Rain-soaked cobblestones." in fake_llm.calls[-1].messages[0]["content"]

    # 2. Request tone_override applies when Session 0 has no tone_override
    resp = client.post(
        f"/api/campaigns/{slug}/session-zero/hooks",
        json={
            "tone_override": {"tags": ["whimsical"], "vibe_note": "Lantern festivals."},
            "agent_id": "lorekeeper",
        },
    )
    assert resp.status_code == 200, resp.text
    assert resp.json()["agent_id"] == "lorekeeper"
    assert "whimsical" in fake_llm.calls[-1].messages[0]["content"]
    assert "Lantern festivals." in fake_llm.calls[-1].messages[0]["content"]

    # 3. Session 0's saved tone_override takes precedence when present
    update_resp = client.put(
        f"/api/campaigns/{slug}/sessions/session-0",
        json={
            "title": "Session 0",
            "session_number": 0,
            "tone_override": {"tags": ["noir"], "vibe_note": "Smoke-filled parlors."},
        },
    )
    assert update_resp.status_code == 200, update_resp.text

    resp = client.post(
        f"/api/campaigns/{slug}/session-zero/hooks",
        json={"tone_override": {"tags": ["whimsical"], "vibe_note": "Lantern festivals."}},
    )
    assert resp.status_code == 200, resp.text
    assert "noir" in fake_llm.calls[-1].messages[0]["content"]
    assert "Smoke-filled parlors." in fake_llm.calls[-1].messages[0]["content"]


def test_session_zero_hooks_unknown_agent_returns_400(workspace_dir: Path) -> None:
    fake_llm = FakeLLMProvider(tokens=["unused"])
    app = create_app(workspace_dir=workspace_dir, llm_provider=fake_llm)
    client = TestClient(app)
    slug = _create_campaign(client)

    resp = client.post(
        f"/api/campaigns/{slug}/session-zero/hooks",
        json={"agent_id": "does-not-exist"},
    )
    assert resp.status_code == 400
    assert len(fake_llm.calls) == 0


def test_session_zero_starter_content_parses_fenced_json_without_writing_to_disk(
    workspace_dir: Path,
) -> None:
    fenced_json = """```json
{
  "npcs": [
    {
      "name": "Warden Vex",
      "role": "Harbor Watch Captain",
      "public_knowledge": "Knows every smuggler's cove.",
      "dm_only_notes": "Secretly owes the Bell Syndicate."
    }
  ],
  "quests": [
    {
      "title": "Recover the Drowned Bell",
      "quest_giver": "Warden Vex",
      "objective": "Dive into the sunken nave before high tide.",
      "stakes_rewards": "200 gp and harbor passage."
    }
  ],
  "plot_threads": [
    {
      "title": "The Rising Tide",
      "what_happened": "The cathedral bells began ringing underwater.",
      "active_tensions": "Fishermen refuse to sail past the breakwater."
    }
  ]
}
```"""
    fake_llm = FakeLLMProvider(tokens=[fenced_json])
    app = create_app(workspace_dir=workspace_dir, llm_provider=fake_llm)
    client = TestClient(app)
    slug = _create_campaign(client)

    before = _snapshot_files(workspace_dir)

    resp = client.post(
        f"/api/campaigns/{slug}/session-zero/starter-content",
        json={"prompt": "Maritime gothic starter pack."},
    )

    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["model"]
    assert body["agent_id"] == "tavern-bard"
    assert len(body["npcs"]) == 1
    assert body["npcs"][0]["name"] == "Warden Vex"
    assert body["npcs"][0]["dm_only_notes"] == "Secretly owes the Bell Syndicate."
    assert len(body["quests"]) == 1
    assert body["quests"][0]["title"] == "Recover the Drowned Bell"
    assert len(body["plot_threads"]) == 1
    assert body["plot_threads"][0]["title"] == "The Rising Tide"
    assert _snapshot_files(workspace_dir) == before


def test_session_zero_starter_content_respects_include_flags(
    workspace_dir: Path,
) -> None:
    raw_json = (
        '{"npcs": [{"name": "Mira"}], '
        '"quests": [{"title": "Ignored Quest"}], '
        '"plot_threads": [{"title": "Ignored Thread"}]}'
    )
    fake_llm = FakeLLMProvider(tokens=[raw_json])
    app = create_app(workspace_dir=workspace_dir, llm_provider=fake_llm)
    client = TestClient(app)
    slug = _create_campaign(client)

    resp = client.post(
        f"/api/campaigns/{slug}/session-zero/starter-content",
        json={
            "include_npcs": True,
            "include_quests": False,
            "include_plot_threads": False,
        },
    )

    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert [n["name"] for n in body["npcs"]] == ["Mira"]
    assert body["quests"] == []
    assert body["plot_threads"] == []


def test_session_zero_starter_content_invalid_json_returns_502(
    workspace_dir: Path,
) -> None:
    fake_llm = FakeLLMProvider(tokens=["Here are some ideas: not valid json at all!"])
    app = create_app(workspace_dir=workspace_dir, llm_provider=fake_llm)
    client = TestClient(app)
    slug = _create_campaign(client)

    resp = client.post(f"/api/campaigns/{slug}/session-zero/starter-content", json={})
    assert resp.status_code == 502
    assert "invalid JSON" in resp.json()["detail"]


def test_session_zero_starter_content_schema_violation_returns_502(
    workspace_dir: Path,
) -> None:
    # NPCWrite requires a non-blank name
    fake_llm = FakeLLMProvider(tokens=['{"npcs": [{"name": "   "}]}'])
    app = create_app(workspace_dir=workspace_dir, llm_provider=fake_llm)
    client = TestClient(app)
    slug = _create_campaign(client)

    resp = client.post(f"/api/campaigns/{slug}/session-zero/starter-content", json={})
    assert resp.status_code == 502
    assert "schema validation" in resp.json()["detail"]


def test_session_zero_starter_content_unknown_agent_returns_400(
    workspace_dir: Path,
) -> None:
    fake_llm = FakeLLMProvider(tokens=['{"npcs": []}'])
    app = create_app(workspace_dir=workspace_dir, llm_provider=fake_llm)
    client = TestClient(app)
    slug = _create_campaign(client)

    resp = client.post(
        f"/api/campaigns/{slug}/session-zero/starter-content",
        json={"agent_id": "nonexistent-agent"},
    )
    assert resp.status_code == 400
    assert len(fake_llm.calls) == 0


def test_session_zero_hooks_missing_campaign_returns_404(workspace_dir: Path) -> None:
    fake_llm = FakeLLMProvider(tokens=["unused"])
    app = create_app(workspace_dir=workspace_dir, llm_provider=fake_llm)
    client = TestClient(app)

    resp = client.post("/api/campaigns/no-such-campaign/session-zero/hooks", json={})
    assert resp.status_code == 404
    assert len(fake_llm.calls) == 0


def test_session_zero_starter_content_missing_campaign_returns_404(workspace_dir: Path) -> None:
    fake_llm = FakeLLMProvider(tokens=['{"npcs": []}'])
    app = create_app(workspace_dir=workspace_dir, llm_provider=fake_llm)
    client = TestClient(app)

    resp = client.post("/api/campaigns/no-such-campaign/session-zero/starter-content", json={})
    assert resp.status_code == 404
    assert len(fake_llm.calls) == 0
