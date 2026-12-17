"""Read paths are pure: GET routes never create or modify files (CODING_STANDARDS.md)."""

import re
from pathlib import Path

from fastapi.routing import APIRoute
from fastapi.testclient import TestClient

PARAMS = {
    "profile_id": "dnd-5e",
    "slug": "missing-campaign",
    "item_slug": "missing",
    "session_slug": "missing",
    "npc_slug": "missing",
    "thread_slug": "missing",
    "entry_slug": "missing",
}


def _tree(root: Path) -> dict[str, tuple[int, int]]:
    return {
        str(p.relative_to(root)): (p.stat().st_size, p.stat().st_mtime_ns)
        for p in sorted(root.rglob("*"))
    }


def _get_paths(client: TestClient, params: dict[str, str]) -> list[str]:
    paths = []
    for route in client.app.routes:  # type: ignore[attr-defined]
        if isinstance(route, APIRoute) and "GET" in route.methods:
            paths.append(re.sub(r"\{(\w+)\}", lambda m: params[m[1]], route.path))
    return paths


def _hit_all(client: TestClient, params: dict[str, str]) -> None:
    paths = _get_paths(client, params)
    assert len(paths) >= 10
    for path in paths:
        client.get(path)


def test_get_routes_do_not_touch_empty_workspace(client: TestClient, workspace_dir: Path) -> None:
    before = _tree(workspace_dir.parent)
    _hit_all(client, PARAMS)
    assert _tree(workspace_dir.parent) == before


def test_get_routes_do_not_touch_populated_workspace(
    client: TestClient, workspace_dir: Path
) -> None:
    slug = client.post("/api/campaigns", json={"name": "Sunken Crown"}).json()["slug"]
    before = _tree(workspace_dir.parent)
    _hit_all(client, {**PARAMS, "slug": slug})
    assert _tree(workspace_dir.parent) == before
