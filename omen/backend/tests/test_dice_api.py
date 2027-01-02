from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from omen.main import create_app


def _seq_rng(values: list[int]):
    """Deterministic RNG returning values from a fixed list."""
    it: Iterator[int] = iter(values)

    def _roll(sides: int) -> int:
        val = next(it)
        assert 1 <= val <= sides, f"Test RNG value {val} out of range 1..{sides}"
        return val

    return _roll


def test_roll_basic_dice_and_modifiers(workspace_dir: Path) -> None:
    app = create_app(workspace_dir=workspace_dir, dice_rng=_seq_rng([4, 6, 3]))
    client = TestClient(app)

    res = client.post("/api/dice/roll", json={"expression": "2d6+1d4+3", "label": "Fireball"})
    assert res.status_code == 200
    body = res.json()

    assert body["expression"] == "2d6+1d4+3"
    assert body["label"] == "Fireball"
    assert body["modifier"] == 3
    assert body["total"] == 16  # 4 + 6 + 3 + 3
    assert body["appended_to_session"] is False
    assert [r["value"] for r in body["rolls"]] == [4, 6, 3]
    assert [r["sides"] for r in body["rolls"]] == [6, 6, 4]
    assert body["rolls"][1]["is_crit"] is True
    assert body["rolls"][0]["is_crit"] is False


def test_roll_keep_and_drop_highest_lowest(workspace_dir: Path) -> None:
    # Advantage: 2d20kh1 -> rolls 7, 19 -> keeps 19
    app = create_app(workspace_dir=workspace_dir, dice_rng=_seq_rng([7, 19, 4, 2, 6, 5]))
    client = TestClient(app)

    adv = client.post("/api/dice/roll", json={"expression": "2d20kh1+4"})
    assert adv.status_code == 200
    adv_body = adv.json()
    assert adv_body["total"] == 23
    assert [(r["value"], r["kept"], r["dropped"]) for r in adv_body["rolls"]] == [
        (7, False, True),
        (19, True, False),
    ]

    # Stat roll: 4d6dl1 -> rolls 4, 2, 6, 5 -> drops 2, keeps 4+6+5=15
    stat = client.post("/api/dice/roll", json={"expression": "4d6dl1"})
    assert stat.status_code == 200
    stat_body = stat.json()
    assert stat_body["total"] == 15
    assert [(r["value"], r["kept"], r["dropped"]) for r in stat_body["rolls"]] == [
        (4, True, False),
        (2, False, True),
        (6, True, False),
        (5, True, False),
    ]


def test_roll_exploding_dice_and_fumble_crit_flags(workspace_dir: Path) -> None:
    # 2d6! -> die 1 rolls 6 (explodes -> 6 -> explodes -> 2), die 2 rolls 1 (fumble)
    app = create_app(workspace_dir=workspace_dir, dice_rng=_seq_rng([6, 6, 2, 1]))
    client = TestClient(app)

    res = client.post("/api/dice/roll", json={"expression": "2d6!"})
    assert res.status_code == 200
    body = res.json()
    assert body["total"] == 15  # 6 + 6 + 2 + 1
    assert [(r["value"], r["exploded"], r["is_crit"], r["is_fumble"]) for r in body["rolls"]] == [
        (6, False, True, False),
        (6, True, True, False),
        (2, True, False, False),
        (1, False, False, True),
    ]


@pytest.mark.parametrize(
    "bad_expr",
    ["   ", "abc", "2d0", "0d6", "1d1!", "2d20kh5", "101d6", "2d6 1d4"],
)
def test_roll_invalid_notation_returns_422(client: TestClient, bad_expr: str) -> None:
    res = client.post("/api/dice/roll", json={"expression": bad_expr})
    assert res.status_code == 422


def test_roll_append_to_session_and_explicit_append(workspace_dir: Path) -> None:
    app = create_app(workspace_dir=workspace_dir, dice_rng=_seq_rng([20, 12]))
    client = TestClient(app)

    # Create campaign + session
    camp = client.post(
        "/api/campaigns",
        json={"name": "Ironkeep", "system_profile": "dnd5e"},
    )
    assert camp.status_code == 201
    camp_slug = camp.json()["slug"]

    sess = client.post(
        f"/api/campaigns/{camp_slug}/sessions",
        json={"title": "Session 1", "session_number": 1, "play_log": "Party enters the crypt."},
    )
    assert sess.status_code == 201
    sess_slug = sess.json()["slug"]

    # Missing session_id with append_to_session=True -> 422
    bad = client.post(
        "/api/dice/roll",
        json={"expression": "1d20", "append_to_session": True, "campaign_id": camp_slug},
    )
    assert bad.status_code == 422

    # Roll with append_to_session=True
    r1 = client.post(
        "/api/dice/roll",
        json={
            "expression": "1d20+5",
            "label": "Initiative",
            "campaign_id": camp_slug,
            "session_id": sess_slug,
            "append_to_session": True,
        },
    )
    assert r1.status_code == 200
    assert r1.json()["appended_to_session"] is True
    assert r1.json()["total"] == 25

    # Roll privately, then explicitly append via /api/dice/append
    r2 = client.post("/api/dice/roll", json={"expression": "1d20", "label": "Perception"})
    assert r2.status_code == 200
    assert r2.json()["appended_to_session"] is False

    appended = client.post(
        "/api/dice/append",
        json={"campaign_id": camp_slug, "session_id": sess_slug, "roll": r2.json()},
    )
    assert appended.status_code == 200
    assert appended.json()["appended_to_session"] is True

    # Verify Session markdown play_log contains both rolls
    fetched = client.get(f"/api/campaigns/{camp_slug}/sessions/{sess_slug}")
    assert fetched.status_code == 200
    play_log = fetched.json()["play_log"]
    assert "Party enters the crypt." in play_log
    assert "**Initiative**" in play_log
    assert "**25**" in play_log
    assert "**Perception**" in play_log
    assert "**12**" in play_log

    # Unknown session -> 404
    missing = client.post(
        "/api/dice/append",
        json={"campaign_id": camp_slug, "session_id": "no-such-session", "roll": r2.json()},
    )
    assert missing.status_code == 404
