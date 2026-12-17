import os
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from omen.main import create_app


@pytest.fixture(autouse=True)
def _isolate_environ() -> Iterator[None]:
    """Fail and restore if a test mutates os.environ without monkeypatch."""
    ignored = {"PYTEST_CURRENT_TEST"}
    before = {k: v for k, v in os.environ.items() if k not in ignored}
    try:
        yield
    finally:
        after = {k: v for k, v in os.environ.items() if k not in ignored}
        leaked = set(after) ^ set(before)
        modified = {k for k in set(after) & set(before) if after[k] != before[k]}
        for k in list(os.environ):
            if k not in ignored and k not in before:
                del os.environ[k]
        for k, v in before.items():
            if os.environ.get(k) != v:
                os.environ[k] = v
    assert not leaked and not modified, (
        f"Test mutated os.environ without monkeypatch: leaked={sorted(leaked)}, "
        f"modified={sorted(modified)}"
    )


@pytest.fixture
def workspace_dir(tmp_path: Path) -> Path:
    return tmp_path / "workspace"


@pytest.fixture
def client(workspace_dir: Path) -> TestClient:
    app = create_app(workspace_dir=workspace_dir)
    return TestClient(app)
