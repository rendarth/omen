from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from omen.main import create_app


@pytest.fixture
def workspace_dir(tmp_path: Path) -> Path:
    return tmp_path / "workspace"


@pytest.fixture
def client(workspace_dir: Path) -> TestClient:
    app = create_app(workspace_dir=workspace_dir)
    return TestClient(app)
