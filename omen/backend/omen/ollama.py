"""Ollama integration: list, pull, delete local models, and assign them to Omen
tiers (npc_dialogue, synthesis, embeddings) via the existing LLM config.

Ollama exposes a local HTTP API (default http://localhost:11434):
- GET  /api/tags   -> list installed models
- POST /api/pull   -> pull a model
- DELETE /api/delete -> delete a model

This module owns the Ollama HTTP client. It never returns API keys; it only
reports model inventory and assignment state.
"""

from __future__ import annotations

import json
import os
import queue
import threading
import urllib.error
import urllib.request
from collections.abc import Iterator
from typing import TYPE_CHECKING, cast

from omen.models import LLMConfigResponse, LLMConfigUpdate, LLMTaskTier, OllamaModel

if TYPE_CHECKING:
    from omen.llm import LLMConfigStore

DEFAULT_OLLAMA_BASE = "http://localhost:11434"
OLLAMA_BASE_ENV = "OMEN_OLLAMA_BASE_URL"


class OllamaError(RuntimeError):
    """Raised when the Ollama API cannot be reached or an operation fails."""


def ollama_base_url() -> str:
    """Return the configured Ollama base URL without a trailing slash."""
    return os.environ.get(OLLAMA_BASE_ENV, DEFAULT_OLLAMA_BASE).rstrip("/")


def _request(
    method: str,
    path: str,
    *,
    payload: dict[str, object] | None = None,
    timeout: float = 30.0,
    base_url: str | None = None,
) -> object:
    resolved_base = (base_url or ollama_base_url()).rstrip("/")
    url = f"{resolved_base}{path}"
    data: bytes | None = None
    headers: dict[str, str] = {}
    if payload is not None:
        data = json.dumps(payload).encode("utf-8")
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(  # noqa: S310 - Ollama base URL is operator-configured
        url, data=data, headers=headers, method=method
    )
    try:
        with urllib.request.urlopen(  # noqa: S310 - Ollama base URL is operator-configured
            req, timeout=timeout
        ) as resp:
            body = resp.read()
    except (urllib.error.URLError, OSError) as exc:
        raise OllamaError(f"Ollama request {method} {path} failed: {exc}") from exc
    if not body:
        return None
    try:
        return json.loads(body)
    except json.JSONDecodeError:
        return body.decode("utf-8")


def list_models(*, base_url: str | None = None) -> list[OllamaModel]:
    """Return installed Ollama models via GET /api/tags."""
    data = _request("GET", "/api/tags", timeout=15.0, base_url=base_url)
    if not isinstance(data, dict):
        return []
    models: list[OllamaModel] = []
    for m in data.get("models", []) or []:
        name = m.get("name") or m.get("model")
        if name:
            models.append(
                OllamaModel(
                    name=str(name),
                    size=m.get("size"),
                    digest=m.get("digest"),
                )
            )
    return models


def pull_model_stream(
    model: str,
    *,
    base_url: str | None = None,
) -> Iterator[dict[str, object]]:
    """Stream NDJSON progress events from Ollama POST /api/pull."""
    resolved_base = (base_url or ollama_base_url()).rstrip("/")
    url = f"{resolved_base}/api/pull"
    data = json.dumps({"name": model, "stream": True}).encode("utf-8")
    req = urllib.request.Request(  # noqa: S310 - Ollama base URL is operator-configured
        url,
        data=data,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        resp = urllib.request.urlopen(  # noqa: S310 - Ollama base URL is operator-configured
            req, timeout=600.0
        )
    except (urllib.error.URLError, OSError) as exc:
        raise OllamaError(f"Ollama request POST /api/pull failed: {exc}") from exc

    def _iter() -> Iterator[dict[str, object]]:
        try:
            for raw_line in resp:
                line = raw_line.decode("utf-8").strip()
                if not line:
                    continue
                try:
                    parsed = json.loads(line)
                except json.JSONDecodeError:
                    continue
                if isinstance(parsed, dict):
                    yield parsed
        except (urllib.error.URLError, OSError) as exc:
            raise OllamaError(f"Ollama pull stream interrupted: {exc}") from exc
        finally:
            resp.close()

    return _iter()


def iter_pull_progress(
    model: str,
    stream: Iterator[dict[str, object]],
) -> Iterator[dict[str, object]]:
    """Normalize raw Ollama pull events into progress payloads."""
    sent_done = False
    try:
        for event in stream:
            if event.get("error"):
                yield {"error": str(event["error"])}
                return
            out: dict[str, object] = {"status": str(event.get("status", ""))}
            if "digest" in event and event["digest"] is not None:
                out["digest"] = event["digest"]
            total = event.get("total")
            completed = event.get("completed")
            if isinstance(total, int):
                out["total"] = total
            if isinstance(completed, int):
                out["completed"] = completed
            if isinstance(total, int) and total > 0 and isinstance(completed, int):
                out["percent"] = min(100, max(0, round((completed / total) * 100)))
            if out["status"] == "success":
                out["done"] = True
                out["model"] = model
                sent_done = True
            yield out
    except OllamaError as exc:
        yield {"error": str(exc)}
        return
    if not sent_done:
        yield {"status": "success", "done": True, "model": model}


class PullJob:
    """In-flight or completed background Ollama model pull."""

    def __init__(self, model: str) -> None:
        self.model = model
        self._lock = threading.Lock()
        self.latest: dict[str, object] | None = None
        self.done = False
        self.error: str | None = None
        self._subscribers: list[queue.Queue[dict[str, object] | None]] = []

    def is_active(self) -> bool:
        with self._lock:
            return not self.done and self.error is None

    def snapshot(self) -> dict[str, object]:
        with self._lock:
            base: dict[str, object] = (
                dict(self.latest) if self.latest is not None else {"status": "Starting pull…"}
            )
            base["model"] = self.model
            if self.done:
                base["done"] = True
            if self.error is not None:
                base["error"] = self.error
            return base

    def add_subscriber(self, *, seed_latest: bool) -> queue.Queue[dict[str, object] | None]:
        sub: queue.Queue[dict[str, object] | None] = queue.Queue()
        with self._lock:
            if seed_latest and self.latest is not None:
                sub.put(dict(self.latest))
            if self.done or self.error is not None:
                sub.put(None)
            else:
                self._subscribers.append(sub)
        return sub

    def unsubscribe(self, sub: queue.Queue[dict[str, object] | None]) -> None:
        with self._lock:
            if sub in self._subscribers:
                self._subscribers.remove(sub)

    def publish(self, payload: dict[str, object]) -> None:
        with self._lock:
            self.latest = dict(payload)
            if payload.get("done"):
                self.done = True
            if payload.get("error"):
                self.error = str(payload["error"])
            for sub in list(self._subscribers):
                sub.put(dict(payload))

    def finish(self) -> None:
        with self._lock:
            if self.error is None:
                self.done = True
            for sub in list(self._subscribers):
                sub.put(None)
            self._subscribers.clear()


class OllamaPullManager:
    """Runs Ollama pulls in background threads so client disconnects don't abort them."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._jobs: dict[str, PullJob] = {}

    def start_or_attach(
        self,
        model: str,
        *,
        base_url: str | None = None,
    ) -> tuple[PullJob, queue.Queue[dict[str, object] | None]]:
        """Start a background pull for *model* or attach to an already-active one."""
        key = model.strip()
        with self._lock:
            existing = self._jobs.get(key)
            if existing is not None and existing.is_active():
                return existing, existing.add_subscriber(seed_latest=True)

        stream = pull_model_stream(key, base_url=base_url)

        with self._lock:
            existing = self._jobs.get(key)
            if existing is not None and existing.is_active():
                stream.close() if hasattr(stream, "close") else None
                return existing, existing.add_subscriber(seed_latest=True)
            job = PullJob(key)
            sub = job.add_subscriber(seed_latest=False)
            self._jobs[key] = job

        thread = threading.Thread(
            target=self._run,
            args=(job, stream),
            name=f"ollama-pull-{key}",
            daemon=True,
        )
        thread.start()
        return job, sub

    @staticmethod
    def _run(job: PullJob, stream: Iterator[dict[str, object]]) -> None:
        try:
            for payload in iter_pull_progress(job.model, stream):
                job.publish(payload)
        finally:
            job.finish()

    @staticmethod
    def subscribe(
        job: PullJob,
        sub: queue.Queue[dict[str, object] | None],
    ) -> Iterator[dict[str, object]]:
        try:
            while True:
                item = sub.get()
                if item is None:
                    break
                yield item
        finally:
            job.unsubscribe(sub)

    def active_pulls(self) -> list[dict[str, object]]:
        with self._lock:
            jobs = list(self._jobs.values())
        return [job.snapshot() for job in jobs if job.is_active()]


def pull_model(model: str, *, base_url: str | None = None) -> None:
    """Pull a model via POST /api/pull and wait for completion."""
    for event in pull_model_stream(model, base_url=base_url):
        if "error" in event:
            raise OllamaError(str(event["error"]))


def delete_model(model: str, *, base_url: str | None = None) -> None:
    """Delete a model via DELETE /api/delete."""
    _request("DELETE", "/api/delete", payload={"name": model}, timeout=60.0, base_url=base_url)


def is_available(*, base_url: str | None = None) -> bool:
    """Return True if Ollama is reachable."""
    try:
        list_models(base_url=base_url)
        return True
    except OllamaError:
        return False


def _normalize_ollama_model(model: str) -> str:
    """Ensure *model* has a single lowercase ``ollama/`` provider prefix."""
    stripped = model.strip()
    if stripped.lower().startswith("ollama/"):
        return f"ollama/{stripped[len('ollama/') :].strip()}"
    return f"ollama/{stripped}"


def assign_tier(
    llm_config: LLMConfigStore,
    tier: LLMTaskTier,
    model: str,
) -> LLMConfigResponse:
    """Verify Ollama is reachable and assign *model* to *tier* across profiles."""
    resolved_base = llm_config.ollama_base_url()
    list_models(base_url=resolved_base)
    normalized_model = _normalize_ollama_model(model)
    current = llm_config.get()
    global_overrides: dict[LLMTaskTier, str] = cast(
        dict[LLMTaskTier, str], {**current.global_overrides, tier: normalized_model}
    )
    overrides_map: dict[str, dict[LLMTaskTier, str]] = {
        pid: cast(
            dict[LLMTaskTier, str],
            {**overrides, tier: normalized_model} if tier in overrides else overrides,
        )
        for pid, overrides in current.profile_overrides.items()
    }
    return llm_config.update(
        LLMConfigUpdate(
            mode="local",
            api_base=resolved_base,
            global_overrides=global_overrides,
            profile_overrides=overrides_map,
        )
    )
