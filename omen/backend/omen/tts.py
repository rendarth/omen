from __future__ import annotations

import io
import json
import os
import re
import shutil
import subprocess
import urllib.error
import urllib.request
import wave
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Protocol

from omen.models import TTSConfigResponse, TTSConfigUpdate, TTSSettingSource


class TTSProviderError(RuntimeError):
    """Raised when a TTS provider cannot synthesize audio."""


class TTSConfigStore:
    """Persists GUI-configured TTS settings with GUI-over-env precedence."""

    def __init__(self, workspace_dir: Path) -> None:
        self._config_path = workspace_dir / "tts_config.json"

    def _load(self) -> dict[str, Any]:
        try:
            raw = json.loads(self._config_path.read_text(encoding="utf-8"))
        except (FileNotFoundError, OSError, json.JSONDecodeError):
            return {}
        return raw if isinstance(raw, dict) else {}

    def _resolve_field(
        self, raw: dict[str, Any], key: str, env_var: str
    ) -> tuple[str | None, TTSSettingSource]:
        raw_val = raw.get(key)
        if isinstance(raw_val, str) and raw_val.strip():
            return raw_val.strip(), "gui"
        env_val = os.environ.get(env_var, "").strip()
        if env_val:
            return env_val, "env"
        return None, "unset"

    def get(self) -> TTSConfigResponse:
        raw = self._load()
        local_tts_url, local_tts_url_source = self._resolve_field(
            raw, "local_tts_url", "OMEN_LOCAL_TTS_URL"
        )
        piper_model, piper_model_source = self._resolve_field(
            raw, "piper_model", "OMEN_PIPER_MODEL"
        )
        return TTSConfigResponse(
            local_tts_url=local_tts_url,
            piper_model=piper_model,
            local_tts_url_source=local_tts_url_source,
            piper_model_source=piper_model_source,
        )

    def _write_raw(self, data: dict[str, Any]) -> None:
        self._config_path.parent.mkdir(parents=True, exist_ok=True)
        self._config_path.write_text(json.dumps(data, indent=2), encoding="utf-8")

    def update(self, payload: TTSConfigUpdate) -> TTSConfigResponse:
        raw = self._load()
        fields = payload.model_fields_set
        if "local_tts_url" in fields:
            cleaned = (payload.local_tts_url or "").strip()
            if cleaned:
                raw["local_tts_url"] = cleaned
            else:
                raw.pop("local_tts_url", None)
        if "piper_model" in fields:
            cleaned = (payload.piper_model or "").strip()
            if cleaned:
                raw["piper_model"] = cleaned
            else:
                raw.pop("piper_model", None)
        self._write_raw(raw)
        return self.get()

    def clear(self) -> TTSConfigResponse:
        if self._config_path.exists():
            self._config_path.unlink()
        return self.get()


@dataclass(frozen=True)
class AudioChunk:
    audio: bytes
    media_type: str = "audio/wav"


class TTSProvider(Protocol):
    def synthesize(self, text: str, *, voice_id: str = "") -> AudioChunk: ...


_PIPER_DEFAULT_SAMPLE_RATE = 22050


def _read_piper_sample_rate(model_path: str) -> int:
    config_path = f"{model_path}.json"
    try:
        with Path(config_path).open(encoding="utf-8") as fh:
            data = json.load(fh)
        audio_cfg = data.get("audio")
        if isinstance(audio_cfg, dict):
            rate = audio_cfg.get("sample_rate")
            if isinstance(rate, int) and rate > 0:
                return rate
    except (OSError, ValueError, TypeError):
        pass
    return _PIPER_DEFAULT_SAMPLE_RATE


def _pcm16_to_wav(pcm: bytes, *, sample_rate: int = _PIPER_DEFAULT_SAMPLE_RATE) -> bytes:
    if pcm.startswith(b"RIFF"):
        return pcm
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wav_file:
        wav_file.setnchannels(1)
        wav_file.setsampwidth(2)
        wav_file.setframerate(sample_rate)
        wav_file.writeframes(pcm)
    return buf.getvalue()


def _post_json_audio(
    url: str,
    payload: dict[str, object],
    *,
    headers: dict[str, str] | None = None,
    timeout: float,
    default_media_type: str,
    error_prefix: str,
    use_response_content_type: bool = False,
) -> AudioChunk:
    body = json.dumps(payload).encode("utf-8")
    req_headers = {"Content-Type": "application/json", **(headers or {})}
    req = urllib.request.Request(  # noqa: S310 - URL comes from local TTS config
        url,
        data=body,
        headers=req_headers,
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:  # noqa: S310 - same local-config URL as the request above
            audio = resp.read()
            if use_response_content_type:
                content_type = resp.headers.get("Content-Type", default_media_type)
                media_type = content_type.split(";")[0].strip() or default_media_type
            else:
                media_type = default_media_type
            return AudioChunk(audio=audio, media_type=media_type)
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        raise TTSProviderError(f"{error_prefix}: {exc}") from exc


def _require_api_key(configured: str | None, env_var: str, provider_label: str) -> str:
    key = configured or os.environ.get(env_var, "").strip()
    if not key:
        raise TTSProviderError(f"{env_var} is required for {provider_label} TTS.")
    return key


class _BaseTTSProvider:
    """Shared empty-input guard for concrete TTS providers."""

    _empty_media_type: str = "audio/wav"

    def synthesize(self, text: str, *, voice_id: str = "") -> AudioChunk:
        cleaned = text.strip()
        if not cleaned:
            return AudioChunk(audio=b"", media_type=self._empty_media_type)
        return self._synthesize_cleaned(cleaned, voice_id=voice_id)

    def _synthesize_cleaned(self, text: str, *, voice_id: str = "") -> AudioChunk:
        raise NotImplementedError


class LocalTTSProvider(_BaseTTSProvider):
    """Fast local TTS adapter supporting Kokoro/Piper HTTP endpoints or Piper CLI.

    Resolution order:
    1. ``OMEN_LOCAL_TTS_URL`` (e.g. Kokoro-FastAPI or local OpenAI-compatible
       ``/v1/audio/speech`` endpoint).
    2. ``piper`` CLI binary on ``PATH`` (uses ``voice_id`` or ``OMEN_PIPER_MODEL``).
    """

    _empty_media_type = "audio/wav"

    def __init__(
        self,
        *,
        base_url: str | None = None,
        piper_model: str | None = None,
        config_store: TTSConfigStore | None = None,
        default_voice: str = "af_heart",
        timeout: float = 30.0,
    ) -> None:
        self._base_url = base_url
        self._piper_model = piper_model
        self._config_store = config_store
        self._default_voice = default_voice
        self._timeout = timeout

    def _synthesize_cleaned(self, text: str, *, voice_id: str = "") -> AudioChunk:
        cfg = self._config_store.get() if self._config_store is not None else None
        url = (
            self._base_url
            or (cfg.local_tts_url if cfg is not None else None)
            or ("" if cfg is not None else os.environ.get("OMEN_LOCAL_TTS_URL", "").strip())
        )
        if url:
            return self._synthesize_http(url, text, voice_id or self._default_voice)

        piper_bin = shutil.which("piper")
        model = (
            self._piper_model
            or (cfg.piper_model if cfg is not None else None)
            or ("" if cfg is not None else os.environ.get("OMEN_PIPER_MODEL", "").strip())
        )
        if piper_bin and model:
            speaker = voice_id.strip() if voice_id.strip().isdigit() else None
            return self._synthesize_piper(piper_bin, model, text, speaker=speaker)

        raise TTSProviderError(
            "Local TTS is not configured. Set OMEN_LOCAL_TTS_URL (e.g. Kokoro-FastAPI) "
            "or install piper with OMEN_PIPER_MODEL."
        )

    def _synthesize_http(self, base_url: str, text: str, voice: str) -> AudioChunk:
        endpoint = (
            base_url
            if base_url.rstrip("/").endswith("/audio/speech")
            else f"{base_url.rstrip('/')}/v1/audio/speech"
        )
        return _post_json_audio(
            endpoint,
            {
                "model": "kokoro",
                "input": text,
                "voice": voice,
                "response_format": "wav",
            },
            timeout=self._timeout,
            default_media_type="audio/wav",
            error_prefix="Local TTS HTTP request failed",
            use_response_content_type=True,
        )

    def _synthesize_piper(
        self,
        piper_bin: str,
        model: str,
        text: str,
        *,
        speaker: str | None = None,
    ) -> AudioChunk:
        cmd = [piper_bin, "--model", model, "--output_raw"]
        if speaker is not None:
            cmd.extend(["--speaker", speaker])
        try:
            result = subprocess.run(  # noqa: S603 - fixed argv, no shell
                cmd,
                input=text.encode("utf-8"),
                capture_output=True,
                check=True,
                timeout=self._timeout,
            )
            sample_rate = _read_piper_sample_rate(model)
            wav_bytes = _pcm16_to_wav(result.stdout, sample_rate=sample_rate)
            return AudioChunk(
                audio=wav_bytes,
                media_type="audio/wav",
            )
        except (subprocess.SubprocessError, OSError) as exc:
            raise TTSProviderError(f"Piper TTS synthesis failed: {exc}") from exc


class OpenAITTSProvider(_BaseTTSProvider):
    """Optional cloud TTS adapter for OpenAI /v1/audio/speech."""

    _empty_media_type = "audio/mpeg"

    def __init__(
        self,
        *,
        api_key: str | None = None,
        model: str = "gpt-4o-mini-tts",
        default_voice: str = "alloy",
        timeout: float = 30.0,
    ) -> None:
        self._api_key = api_key
        self._model = model
        self._default_voice = default_voice
        self._timeout = timeout

    def _synthesize_cleaned(self, text: str, *, voice_id: str = "") -> AudioChunk:
        key = _require_api_key(self._api_key, "OPENAI_API_KEY", "OpenAI")

        return _post_json_audio(
            "https://api.openai.com/v1/audio/speech",
            {
                "model": self._model,
                "input": text,
                "voice": voice_id or self._default_voice,
                "response_format": "mp3",
            },
            headers={"Authorization": f"Bearer {key}"},
            timeout=self._timeout,
            default_media_type="audio/mpeg",
            error_prefix="OpenAI TTS request failed",
        )


class ElevenLabsTTSProvider(_BaseTTSProvider):
    """Optional cloud TTS adapter for ElevenLabs text-to-speech."""

    _empty_media_type = "audio/mpeg"

    def __init__(
        self,
        *,
        api_key: str | None = None,
        model_id: str = "eleven_turbo_v2_5",
        default_voice_id: str = "21m00Tcm4TlvDq8ikWAM",
        timeout: float = 30.0,
    ) -> None:
        self._api_key = api_key
        self._model_id = model_id
        self._default_voice_id = default_voice_id
        self._timeout = timeout

    def _synthesize_cleaned(self, text: str, *, voice_id: str = "") -> AudioChunk:
        key = _require_api_key(self._api_key, "ELEVENLABS_API_KEY", "ElevenLabs")

        target_voice = voice_id or self._default_voice_id
        return _post_json_audio(
            f"https://api.elevenlabs.io/v1/text-to-speech/{target_voice}",
            {"text": text, "model_id": self._model_id},
            headers={"Accept": "audio/mpeg", "xi-api-key": key},
            timeout=self._timeout,
            default_media_type="audio/mpeg",
            error_prefix="ElevenLabs TTS request failed",
        )


class TTSProviderRegistry:
    """Routes per-NPC voice provider names to registered TTSProvider adapters."""

    def __init__(
        self,
        providers: dict[str, TTSProvider] | None = None,
        default_provider: str = "local",
        tts_config: TTSConfigStore | None = None,
    ) -> None:
        self._default_provider = default_provider
        if providers is not None:
            self._providers: dict[str, TTSProvider] = {
                k.strip().lower(): v for k, v in providers.items()
            }
        else:
            local = LocalTTSProvider(config_store=tts_config)
            self._providers = {
                "local": local,
                "kokoro": local,
                "piper": local,
                "openai": OpenAITTSProvider(),
                "elevenlabs": ElevenLabsTTSProvider(),
            }

    def resolve(self, provider_name: str) -> tuple[str, TTSProvider]:
        normalized = provider_name.strip().lower() or self._default_provider
        provider = self._providers.get(normalized)
        if provider is None:
            available = ", ".join(sorted(self._providers))
            raise TTSProviderError(f"Unknown TTS provider '{normalized}'. Available: {available}")
        return normalized, provider

    def available_providers(self) -> list[str]:
        return sorted(self._providers)


_ABBREVIATIONS = frozenset(
    {"mr", "mrs", "ms", "dr", "prof", "sr", "jr", "st", "vs", "etc", "capt", "lt", "sgt"}
)
_SENTENCE_BOUNDARY_RE = re.compile(r"([.!?]+(?:[\"')\]]+)?)(?=\s|$)|\n+")


class SentenceChunker:
    """Incrementally splits streamed LLM tokens into complete sentences."""

    def __init__(self) -> None:
        self._buffer = ""

    def push(self, token: str) -> list[str]:
        if not token:
            return []
        self._buffer += token
        sentences: list[str] = []

        while True:
            match = self._find_next_boundary(self._buffer)
            if match is None:
                break
            end = match.end()
            candidate = self._buffer[:end].strip()
            self._buffer = self._buffer[end:].lstrip()
            if candidate:
                sentences.append(candidate)

        return sentences

    def flush(self) -> str | None:
        remaining = self._buffer.strip()
        self._buffer = ""
        return remaining or None

    def _find_next_boundary(self, text: str) -> re.Match[str] | None:
        for match in _SENTENCE_BOUNDARY_RE.finditer(text):
            end = match.end()
            matched_text = match.group(0)
            if "\n" in matched_text:
                return match
            # Require trailing whitespace after terminal punctuation so we don't
            # split mid-token (e.g., "3." followed by "14" or "..." still streaming).
            if end >= len(text):
                continue
            if not text[end].isspace():
                continue
            if matched_text.startswith(".") and len(matched_text) == 1:
                prefix = text[: match.start()]
                word_match = re.search(r"([A-Za-z]+)$", prefix)
                if word_match and word_match.group(1).lower() in _ABBREVIATIONS:
                    continue
            return match
        return None
