"""Tests for Docker Compose stack configuration and containerized LLM env defaults."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest
import yaml

from omen.llm import LLMConfigStore
from omen.models import LLMConfigUpdate

REPO_ROOT = Path(__file__).resolve().parents[2]


def _load_yaml(path: Path) -> dict[str, Any]:
    data = yaml.safe_load(path.read_text(encoding="utf-8"))
    assert isinstance(data, dict), f"{path} must be a YAML mapping"
    return data


def test_llm_config_store_respects_container_env_defaults(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("OMEN_LLM_MODE", "local")
    monkeypatch.setenv("OMEN_OLLAMA_BASE_URL", "http://ollama:11434")
    monkeypatch.setenv("OMEN_DEFAULT_NPC_DIALOGUE_MODEL", "ollama/rocinante-12b")
    monkeypatch.setenv("OMEN_DEFAULT_SYNTHESIS_MODEL", "ollama/rocinante-12b")

    store = LLMConfigStore(tmp_path)
    effective = store.resolve("dnd5e")

    assert effective.mode == "local"
    assert effective.api_base == "http://ollama:11434"
    assert effective.npc_dialogue == "ollama/rocinante-12b"
    assert effective.synthesis == "ollama/rocinante-12b"


def test_llm_config_store_saved_overrides_beat_env_defaults(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("OMEN_LLM_MODE", "local")
    monkeypatch.setenv("OMEN_OLLAMA_BASE_URL", "http://ollama:11434")
    monkeypatch.setenv("OMEN_DEFAULT_NPC_DIALOGUE_MODEL", "ollama/rocinante-12b")

    store = LLMConfigStore(tmp_path)
    store.update(
        LLMConfigUpdate(
            api_base="http://custom-ollama:11434",
            global_overrides={"npc_dialogue": "ollama/llama3.1:8b"},
        )
    )
    effective = store.resolve("dnd5e")

    assert effective.api_base == "http://custom-ollama:11434"
    assert effective.npc_dialogue == "ollama/llama3.1:8b"


def test_docker_compose_makes_ollama_optional_and_skips_autopull() -> None:
    compose = _load_yaml(REPO_ROOT / "docker-compose.yml")
    services = compose["services"]

    assert {"ollama", "omen"} <= set(services)
    assert "ollama-init" not in services
    assert "frontend" not in services
    assert "backend" not in services

    assert "ollama" in services["ollama"].get("profiles", [])
    assert "depends_on" not in services["omen"]

    omen_env = services["omen"]["environment"]
    env_str = "\n".join(omen_env) if isinstance(omen_env, list) else str(omen_env)
    assert "http://ollama:11434" in env_str
    assert "rocinante-12b" not in env_str

    assert "ghcr.io/rendarth/omen:" in services["omen"]["image"]


def test_gpu_compose_overrides_define_nvidia_and_rocm_passthrough() -> None:
    nvidia = _load_yaml(REPO_ROOT / "docker-compose.nvidia.yml")
    nvidia_ollama = nvidia["services"]["ollama"]
    devices = nvidia_ollama["deploy"]["resources"]["reservations"]["devices"]
    assert any(d.get("driver") == "nvidia" for d in devices)

    rocm = _load_yaml(REPO_ROOT / "docker-compose.rocm.yml")
    rocm_ollama = rocm["services"]["ollama"]
    assert "rocm" in rocm_ollama["image"]
    assert "/dev/kfd" in rocm_ollama["devices"]
    assert "/dev/dri" in rocm_ollama["devices"]


def test_containerfile_builds_all_in_one_image() -> None:
    containerfile = (REPO_ROOT / "Containerfile").read_text(encoding="utf-8")
    assert "FROM node:" in containerfile
    assert "FROM python:" in containerfile
    assert "OMEN_STATIC_DIR=/app/static" in containerfile
    assert "EXPOSE 8000" in containerfile
    assert "uvicorn" in containerfile
