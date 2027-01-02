"""Credentials and Ollama management routes."""

import json
from collections.abc import Iterator

from fastapi import APIRouter, HTTPException, status
from fastapi.responses import StreamingResponse

from omen.credentials import PROVIDERS, CredentialsStore, test_provider_key
from omen.llm import LLMConfigStore
from omen.models import (
    CredentialsConfigured,
    CredentialsTestResponse,
    CredentialsUpdate,
    LLMConfigResponse,
    LLMTaskTier,
    OllamaModel,
    OllamaPullRequest,
    OllamaTierAssignment,
    TTSConfigResponse,
    TTSConfigUpdate,
)
from omen.ollama import (
    OllamaError,
    OllamaPullManager,
    assign_tier,
    delete_model,
    is_available,
    list_models,
)
from omen.tts import TTSConfigStore

_KNOWN_PROVIDERS: frozenset[str] = frozenset(PROVIDERS)


def _sse_events(events: Iterator[dict[str, object]]) -> Iterator[str]:
    for payload in events:
        yield f"data: {json.dumps(payload)}\n\n"


def build_settings_router(
    credentials: CredentialsStore,
    llm_config: LLMConfigStore,
    tts_config: TTSConfigStore,
) -> APIRouter:
    """Build router for API credential and Ollama management endpoints."""
    router = APIRouter()
    pull_manager = OllamaPullManager()

    def _require_provider(provider: str) -> None:
        if provider not in _KNOWN_PROVIDERS:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Unknown provider '{provider}'.",
            )

    @router.get("/api/credentials", response_model=CredentialsConfigured)
    def list_credentials() -> CredentialsConfigured:
        """Masked status: which providers have a stored API key (never plaintext)."""
        return CredentialsConfigured(
            providers=credentials.configured(),
            api_bases=credentials.api_bases(),
        )

    @router.put("/api/credentials/{provider}", response_model=CredentialsConfigured)
    def update_credential(provider: str, payload: CredentialsUpdate) -> CredentialsConfigured:
        _require_provider(provider)
        fields = payload.model_fields_set
        if "key" in fields:
            credentials.set_key(provider, payload.key)
        if "api_base" in fields:
            credentials.set_api_base(provider, payload.api_base)
        elif "key" in fields and (payload.key is None or not payload.key.strip()):
            credentials.set_api_base(provider, None)
        return CredentialsConfigured(
            providers=credentials.configured(),
            api_bases=credentials.api_bases(),
        )

    @router.delete(
        "/api/credentials/{provider}",
        status_code=status.HTTP_204_NO_CONTENT,
    )
    def clear_credential(provider: str) -> None:
        _require_provider(provider)
        credentials.clear_key(provider)

    @router.post(
        "/api/credentials/{provider}/test",
        response_model=CredentialsTestResponse,
    )
    def test_credential(provider: str) -> CredentialsTestResponse:
        """Verify a stored API key reaches the provider (no key is returned)."""
        _require_provider(provider)
        key = credentials.resolve_key(provider)
        if not key:
            return CredentialsTestResponse(
                ok=False,
                provider=provider,
                detail=f"No API key stored for {provider}.",
            )
        ok, detail = test_provider_key(
            provider,
            key,
            api_base=credentials.get_api_base(provider),
        )
        return CredentialsTestResponse(ok=ok, provider=provider, detail=detail)

    @router.get("/api/ollama/models", response_model=list[OllamaModel])
    def list_ollama_models() -> list[OllamaModel]:
        """List installed Ollama models."""
        try:
            return list_models(base_url=llm_config.ollama_base_url())
        except OllamaError as exc:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=str(exc),
            ) from exc

    @router.get("/api/ollama/models/pulls")
    def list_ollama_pulls() -> list[dict[str, object]]:
        """List currently active background Ollama model pulls."""
        return pull_manager.active_pulls()

    @router.post("/api/ollama/models/pull")
    def pull_ollama_model(payload: OllamaPullRequest) -> StreamingResponse:
        """Start or attach to a background Ollama model pull, streaming SSE progress."""
        try:
            job, sub = pull_manager.start_or_attach(
                payload.model,
                base_url=llm_config.ollama_base_url(),
            )
        except OllamaError as exc:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=str(exc),
            ) from exc
        return StreamingResponse(
            _sse_events(pull_manager.subscribe(job, sub)),
            media_type="text/event-stream",
        )

    @router.delete(
        "/api/ollama/models/{model_name}",
        status_code=status.HTTP_204_NO_CONTENT,
    )
    def delete_ollama_model(model_name: str) -> None:
        """Delete an installed Ollama model."""
        cleaned = model_name.strip()
        if not cleaned or len(model_name) > 200:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Model name must be non-blank and at most 200 characters.",
            )
        try:
            delete_model(cleaned, base_url=llm_config.ollama_base_url())
        except OllamaError as exc:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=str(exc),
            ) from exc

    @router.get("/api/ollama/status", response_model=dict[str, object])
    def ollama_status() -> dict[str, object]:
        """Report whether Ollama is reachable and which model is assigned to each tier."""
        base_url = llm_config.ollama_base_url()
        return {"available": is_available(base_url=base_url), "base_url": base_url}

    @router.put(
        "/api/ollama/tier/{tier}",
        response_model=LLMConfigResponse,
    )
    def assign_ollama_tier(tier: LLMTaskTier, payload: OllamaTierAssignment) -> LLMConfigResponse:
        """Assign an Ollama model to an Omen tier for the active System Profile."""
        if tier != payload.tier:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Tier path '{tier}' does not match body tier '{payload.tier}'.",
            )
        try:
            return assign_tier(llm_config, payload.tier, payload.model)
        except OllamaError as exc:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=str(exc),
            ) from exc

    @router.get("/api/tts/config", response_model=TTSConfigResponse)
    def get_tts_config() -> TTSConfigResponse:
        """Return effective TTS runtime settings (GUI-saved over env fallback)."""
        return tts_config.get()

    @router.put("/api/tts/config", response_model=TTSConfigResponse)
    def update_tts_config(payload: TTSConfigUpdate) -> TTSConfigResponse:
        """Persist or clear GUI-configured TTS runtime settings."""
        return tts_config.update(payload)

    @router.delete("/api/tts/config", response_model=TTSConfigResponse)
    def clear_tts_config() -> TTSConfigResponse:
        """Clear all GUI-configured TTS settings and revert to env/unset defaults."""
        return tts_config.clear()

    return router
