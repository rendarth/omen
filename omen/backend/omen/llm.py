import json
import os
from collections.abc import Iterator
from pathlib import Path
from typing import Any, Literal, Protocol, TypedDict

from omen.models import (
    EffectiveLLMConfig,
    LLMConfigResponse,
    LLMConfigUpdate,
    LLMTaskPreset,
)

TaskTier = Literal["npc_dialogue", "synthesis", "embeddings"]
LLMMode = Literal["cloud", "local"]


class LLMMessage(TypedDict):
    role: Literal["system", "user", "assistant"]
    content: str


class LLMProviderError(RuntimeError):
    """Raised when an LLM provider call fails."""


class LLMProvider(Protocol):
    def complete(
        self,
        model: str,
        messages: list[LLMMessage],
        *,
        api_base: str | None = None,
        temperature: float = 0.7,
    ) -> str: ...

    def stream(
        self,
        model: str,
        messages: list[LLMMessage],
        *,
        api_base: str | None = None,
        temperature: float = 0.7,
    ) -> Iterator[str]: ...


RECOMMENDED_PRESETS: dict[TaskTier, LLMTaskPreset] = {
    "npc_dialogue": LLMTaskPreset(
        cloud="gemini/gemini-2.5-flash",
        local="ollama/llama3.1:8b",
        alternatives=["ollama/qwen2.5:7b"],
    ),
    "synthesis": LLMTaskPreset(
        cloud="anthropic/claude-sonnet-4-20250514",
        local="ollama/qwen2.5:14b",
        alternatives=["gemini/gemini-2.5-pro", "ollama/qwen2.5:32b"],
    ),
    "embeddings": LLMTaskPreset(
        cloud="text-embedding-3-small",
        local="ollama/nomic-embed-text",
        alternatives=[],
    ),
}

DEFAULT_LOCAL_API_BASE = "http://localhost:11434"
_TIER_DEFAULT_ENV: dict[TaskTier, str] = {
    "npc_dialogue": "OMEN_DEFAULT_NPC_DIALOGUE_MODEL",
    "synthesis": "OMEN_DEFAULT_SYNTHESIS_MODEL",
    "embeddings": "OMEN_DEFAULT_EMBEDDINGS_MODEL",
}


VALID_TASK_TIERS: frozenset[str] = frozenset({"npc_dialogue", "synthesis", "embeddings"})
_LOCAL_MODEL_PREFIXES = ("ollama/", "ollama_chat/", "llama_cpp/", "vllm/")
_OPENROUTER_PREFIX = "openrouter/"


def is_local_model(model: str) -> bool:
    return model.strip().lower().startswith(_LOCAL_MODEL_PREFIXES)


def _resolve_litellm_model(model: str) -> tuple[str, str | None]:
    """Resolve explicit openrouter/ prefix at the LiteLLM boundary.

    Returns (litellm_model, custom_llm_provider). Raises LLMProviderError if
    an explicit openrouter/ prefix has an empty model slug.
    """
    stripped = model.strip()
    if stripped.lower().startswith(_OPENROUTER_PREFIX):
        slug = stripped[len(_OPENROUTER_PREFIX) :].strip()
        if not slug:
            raise LLMProviderError(
                f"Invalid OpenRouter model '{model}': model slug after 'openrouter/' cannot be empty."
            )
        return slug, "openrouter"
    return model, None


def _format_provider_error(action: str, model: str, exc: Exception, *, is_openrouter: bool) -> str:
    msg = f"LLM {action} failed for {model}: {exc}"
    if (
        not is_openrouter
        and not is_local_model(model)
        and os.environ.get("OPENROUTER_API_KEY", "").strip()
    ):
        msg += (
            " (Hint: OPENROUTER_API_KEY is configured — prefix the model with "
            "'openrouter/' to route through OpenRouter.)"
        )
    return msg


def _build_completion_kwargs(
    model: str,
    messages: list[LLMMessage],
    *,
    api_base: str | None,
    temperature: float,
    stream: bool,
) -> dict[str, Any]:
    resolved_model, custom_provider = _resolve_litellm_model(model)
    kwargs: dict[str, Any] = {
        "model": resolved_model,
        "messages": messages,
        "temperature": temperature,
        "stream": stream,
    }
    if custom_provider is not None:
        kwargs["custom_llm_provider"] = custom_provider
    if api_base and is_local_model(model):
        kwargs["api_base"] = api_base
    return kwargs


class LiteLLMProvider:
    """Unified LLM provider backed by LiteLLM (cloud APIs + local Ollama/llama.cpp)."""

    def complete(
        self,
        model: str,
        messages: list[LLMMessage],
        *,
        api_base: str | None = None,
        temperature: float = 0.7,
    ) -> str:
        kwargs = _build_completion_kwargs(
            model, messages, api_base=api_base, temperature=temperature, stream=False
        )
        import litellm

        is_openrouter = kwargs.get("custom_llm_provider") == "openrouter"
        try:
            response = litellm.completion(**kwargs)
            content = response.choices[0].message.content
            return str(content) if content is not None else ""
        except Exception as exc:
            raise LLMProviderError(
                _format_provider_error("completion", model, exc, is_openrouter=is_openrouter)
            ) from exc

    def stream(
        self,
        model: str,
        messages: list[LLMMessage],
        *,
        api_base: str | None = None,
        temperature: float = 0.7,
    ) -> Iterator[str]:
        kwargs = _build_completion_kwargs(
            model, messages, api_base=api_base, temperature=temperature, stream=True
        )
        import litellm

        is_openrouter = kwargs.get("custom_llm_provider") == "openrouter"
        try:
            response = litellm.completion(**kwargs)
            for chunk in response:
                choices = getattr(chunk, "choices", None)
                if not choices:
                    continue
                delta = getattr(choices[0], "delta", None)
                text = getattr(delta, "content", None) if delta is not None else None
                if text:
                    yield str(text)
        except Exception as exc:
            raise LLMProviderError(
                _format_provider_error("streaming", model, exc, is_openrouter=is_openrouter)
            ) from exc


class LLMConfigStore:
    """Persists global and per-System-Profile LLM model overrides."""

    def __init__(self, workspace_dir: Path) -> None:
        self._config_path = workspace_dir / "llm_config.json"

    def _read_raw(self) -> dict[str, Any]:
        if not self._config_path.exists():
            return {}
        try:
            data = json.loads(self._config_path.read_text(encoding="utf-8"))
            return data if isinstance(data, dict) else {}
        except (OSError, json.JSONDecodeError):
            return {}

    def ollama_base_url(self) -> str:
        """Return effective Ollama base URL (GUI override > env > localhost default)."""
        raw = self._read_raw()
        stored = raw.get("ollama_base_url")
        if isinstance(stored, str) and stored.strip():
            return stored.strip().rstrip("/")
        env_url = os.environ.get("OMEN_OLLAMA_BASE_URL", "").strip()
        if env_url:
            return env_url.rstrip("/")
        return DEFAULT_LOCAL_API_BASE

    def get(self) -> LLMConfigResponse:
        raw = self._read_raw()
        mode_val = raw.get("mode", os.environ.get("OMEN_LLM_MODE", "cloud"))
        mode: LLMMode = "local" if mode_val == "local" else "cloud"
        api_base = raw.get("api_base")
        if api_base is not None:
            api_base = str(api_base).strip() or None
        global_overrides = {
            str(k): str(v).strip()
            for k, v in (raw.get("global_overrides") or {}).items()
            if str(v).strip()
        }
        profile_overrides: dict[str, dict[str, str]] = {}
        for profile_id, overrides in (raw.get("profile_overrides") or {}).items():
            if isinstance(overrides, dict):
                cleaned = {str(k): str(v).strip() for k, v in overrides.items() if str(v).strip()}
                if cleaned:
                    profile_overrides[str(profile_id)] = cleaned
        return LLMConfigResponse(
            mode=mode,
            api_base=api_base,
            ollama_base_url=self.ollama_base_url(),
            presets={str(k): v for k, v in RECOMMENDED_PRESETS.items()},
            global_overrides=global_overrides,
            profile_overrides=profile_overrides,
        )

    def update(self, payload: LLMConfigUpdate) -> LLMConfigResponse:
        raw = self._read_raw()
        fields = payload.model_fields_set
        if "mode" in fields:
            if payload.mode is None:
                raw.pop("mode", None)
            else:
                raw["mode"] = payload.mode
        if "api_base" in fields:
            cleaned_base = (payload.api_base or "").strip() or None
            if cleaned_base is None:
                raw.pop("api_base", None)
            else:
                raw["api_base"] = cleaned_base
        if "ollama_base_url" in fields:
            cleaned_ollama = (payload.ollama_base_url or "").strip().rstrip("/") or None
            if cleaned_ollama is None:
                raw.pop("ollama_base_url", None)
            else:
                raw["ollama_base_url"] = cleaned_ollama
        if "global_overrides" in fields:
            if payload.global_overrides is None:
                raw.pop("global_overrides", None)
            else:
                cleaned_global = {
                    str(k): str(v).strip()
                    for k, v in payload.global_overrides.items()
                    if str(v).strip()
                }
                if cleaned_global:
                    raw["global_overrides"] = cleaned_global
                else:
                    raw.pop("global_overrides", None)
        if "profile_overrides" in fields:
            if payload.profile_overrides is None:
                raw.pop("profile_overrides", None)
            else:
                cleaned_profiles: dict[str, dict[str, str]] = {}
                for profile_id, overrides in payload.profile_overrides.items():
                    cleaned = {
                        str(k): str(v).strip() for k, v in overrides.items() if str(v).strip()
                    }
                    if cleaned:
                        cleaned_profiles[str(profile_id)] = cleaned
                if cleaned_profiles:
                    raw["profile_overrides"] = cleaned_profiles
                else:
                    raw.pop("profile_overrides", None)
        self._config_path.parent.mkdir(parents=True, exist_ok=True)
        self._config_path.write_text(json.dumps(raw, indent=2), encoding="utf-8")
        return self.get()

    def resolve(self, system_profile: str) -> EffectiveLLMConfig:
        config = self.get()
        profile_ov = config.profile_overrides.get(system_profile, {})

        def _pick(tier: TaskTier) -> str:
            if profile_ov.get(tier):
                return profile_ov[tier]
            if config.global_overrides.get(tier):
                return config.global_overrides[tier]
            env_default = os.environ.get(_TIER_DEFAULT_ENV[tier], "").strip()
            if env_default:
                return env_default
            preset = RECOMMENDED_PRESETS[tier]
            return preset.local if config.mode == "local" else preset.cloud

        effective_api_base = config.api_base
        if config.mode == "local" and not effective_api_base:
            effective_api_base = config.ollama_base_url

        return EffectiveLLMConfig(
            system_profile=system_profile,
            mode=config.mode,
            api_base=effective_api_base,
            npc_dialogue=_pick("npc_dialogue"),
            synthesis=_pick("synthesis"),
            embeddings=_pick("embeddings"),
        )
