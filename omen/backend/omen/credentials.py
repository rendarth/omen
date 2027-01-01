"""Local credentials store for LLM and cloud TTS provider API keys.

Keys are persisted to a Fernet-encrypted file beside the campaign workspace
(paired with an auto-generated 0600 keyfile, never inside campaign Markdown
data) and are never returned in plaintext from backend endpoints - only
masked/configured status is exposed. Environment variables remain the fallback
for LiteLLM and cloud TTS when no GUI-saved key is configured.
"""

from __future__ import annotations

import json
import os
import urllib.error
import urllib.request
from pathlib import Path

from cryptography.fernet import Fernet, InvalidToken

# Providers the Settings UI can manage. Values are the env-var fallbacks each
# provider reads when no stored key is present.
PROVIDERS: dict[str, str] = {
    "openai": "OPENAI_API_KEY",
    "anthropic": "ANTHROPIC_API_KEY",
    "openrouter": "OPENROUTER_API_KEY",
    "gemini": "GEMINI_API_KEY",
    "custom-openai-compatible": "CUSTOM_OPENAI_COMPATIBLE_API_KEY",
    "elevenlabs": "ELEVENLABS_API_KEY",
}


class CredentialsStore:
    """Persists provider API keys to a Fernet-encrypted workspace file."""

    def __init__(self, workspace_dir: Path) -> None:
        # Credentials live beside the campaign workspace, not inside the
        # campaign Markdown tree, and the whole workspace dir is gitignored.
        self._path = workspace_dir / "credentials.enc"
        self._key_path = workspace_dir / "credentials.key"
        self._legacy_path = workspace_dir / "credentials.json"
        # Track out-of-band env var values and which providers we wrote to
        # os.environ so clearing a stored key restores any env fallback.
        self._env_fallback: dict[str, str | None] = {}
        self._managed_env: set[str] = set()
        self._migrate_legacy_if_needed()

    def _migrate_legacy_if_needed(self) -> None:
        if not self._legacy_path.is_file():
            return
        legacy_data: dict[str, str] = {}
        try:
            raw = json.loads(self._legacy_path.read_text(encoding="utf-8"))
            if isinstance(raw, dict):
                legacy_data = {str(k): str(v) for k, v in raw.items() if v is not None}
        except (OSError, json.JSONDecodeError):
            legacy_data = {}
        existing = self._read()
        merged = {**legacy_data, **existing}
        self._write(merged)
        self._legacy_path.unlink(missing_ok=True)

    def _ensure_key(self) -> bytes:
        self._key_path.parent.mkdir(parents=True, exist_ok=True)
        if not self._key_path.exists():
            key = Fernet.generate_key()
            self._key_path.write_bytes(key)
            self._key_path.chmod(0o600)
            return key
        self._key_path.chmod(0o600)
        return self._key_path.read_bytes().strip()

    def _read(self) -> dict[str, str]:
        if not self._path.exists() or not self._key_path.exists():
            return {}
        try:
            fernet = Fernet(self._key_path.read_bytes().strip())
            decrypted = fernet.decrypt(self._path.read_bytes())
            data = json.loads(decrypted.decode("utf-8"))
            return data if isinstance(data, dict) else {}
        except (OSError, InvalidToken, ValueError, json.JSONDecodeError):
            return {}

    def _write(self, data: dict[str, str]) -> None:
        self._path.parent.mkdir(parents=True, exist_ok=True)
        fernet = Fernet(self._ensure_key())
        encrypted = fernet.encrypt(json.dumps(data, indent=2).encode("utf-8"))
        self._path.write_bytes(encrypted)
        self._path.chmod(0o600)

    def get_key(self, provider: str) -> str | None:
        """Return the stored key for a provider, or None if unset."""
        raw = self._read().get(provider)
        if raw is None:
            return None
        key = str(raw).strip()
        return key or None

    def set_key(self, provider: str, key: str | None) -> None:
        """Store or clear a provider's API key, syncing to the process env so
        LiteLLM and cloud TTS adapters pick it up immediately."""
        if provider not in PROVIDERS:
            raise KeyError(f"Unknown provider '{provider}'.")
        env_var = PROVIDERS[provider]
        data = self._read()
        if key and key.strip():
            if provider not in self._managed_env:
                self._env_fallback[provider] = os.environ.get(env_var)
                self._managed_env.add(provider)
            data[provider] = key.strip()
            os.environ[env_var] = key.strip()
        else:
            data.pop(provider, None)
            if provider in self._managed_env:
                self._managed_env.discard(provider)
                fallback = self._env_fallback.pop(provider, None)
                if fallback is not None:
                    os.environ[env_var] = fallback
                else:
                    os.environ.pop(env_var, None)
        self._write(data)

    def sync_to_env(self) -> None:
        """Promote stored keys into the process environment with GUI-over-env
        precedence, remembering any pre-existing env var as fallback."""
        for provider, env_var in PROVIDERS.items():
            stored = self.get_key(provider)
            if stored:
                if provider not in self._managed_env:
                    self._env_fallback[provider] = os.environ.get(env_var)
                    self._managed_env.add(provider)
                os.environ[env_var] = stored

    def get_api_base(self, provider: str) -> str | None:
        """Return the stored api_base for a provider, or None if unset."""
        raw = self._read().get(f"{provider}:api_base")
        if raw is None:
            return None
        base = str(raw).strip()
        return base or None

    def set_api_base(self, provider: str, api_base: str | None) -> None:
        """Store or clear a provider's api_base URL."""
        if provider not in PROVIDERS:
            raise KeyError(f"Unknown provider '{provider}'.")
        data = self._read()
        key_name = f"{provider}:api_base"
        if api_base and api_base.strip():
            data[key_name] = api_base.strip()
        else:
            data.pop(key_name, None)
        self._write(data)

    def api_bases(self) -> dict[str, str]:
        """Return configured api_base URLs keyed by provider."""
        data = self._read()
        result: dict[str, str] = {}
        for provider in PROVIDERS:
            raw = data.get(f"{provider}:api_base")
            if raw is not None and str(raw).strip():
                result[provider] = str(raw).strip()
        return result

    def clear_key(self, provider: str) -> None:
        self.set_key(provider, None)
        self.set_api_base(provider, None)

    def configured(self) -> dict[str, bool]:
        """Masked status: which providers have a stored key."""
        data = self._read()
        return {provider: bool(str(data.get(provider, "")).strip()) for provider in PROVIDERS}

    def resolve_key(self, provider: str) -> str | None:
        """Resolve a provider's key: stored key first, env var as fallback."""
        stored = self.get_key(provider)
        if stored:
            return stored
        env_var = PROVIDERS[provider]
        env_value = os.environ.get(env_var, "").strip()
        return env_value or None


_PROVIDER_TEST_ENDPOINTS: dict[str, tuple[str, dict[str, str]]] = {
    "openai": ("https://api.openai.com/v1/models", {"Authorization": "Bearer {key}"}),
    "anthropic": (
        "https://api.anthropic.com/v1/models",
        {"x-api-key": "{key}", "anthropic-version": "2023-06-01"},
    ),
    "openrouter": ("https://openrouter.ai/api/v1/models", {"Authorization": "Bearer {key}"}),
    "gemini": (
        "https://generativelanguage.googleapis.com/v1beta/models?key={key}",
        {},
    ),
    "elevenlabs": ("https://api.elevenlabs.io/v1/user", {"xi-api-key": "{key}"}),
}


def test_provider_key(
    provider: str,
    key: str,
    api_base: str | None = None,
) -> tuple[bool, str | None]:
    """Probe a provider's API with the given key, returning (ok, detail).

    The key itself is never returned. Any network or provider error is
    reported as a failed test with the error message as detail.
    """
    if provider == "custom-openai-compatible":
        base = (api_base or "").strip().rstrip("/")
        if not base:
            return (
                False,
                "Custom OpenAI-compatible keys cannot be tested without an api_base.",
            )
        endpoint = f"{base}/models"
        headers_template: dict[str, str] = {"Authorization": "Bearer {key}"}
    else:
        endpoint, headers_template = _PROVIDER_TEST_ENDPOINTS[provider]
    headers = {name: value.format(key=key) for name, value in headers_template.items()}
    req = urllib.request.Request(endpoint, headers=headers, method="GET")  # noqa: S310 - validated http(s) provider endpoint
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:  # noqa: S310 - validated http(s) provider endpoint
            resp.read()
        return True, None
    except (urllib.error.URLError, OSError) as exc:
        return False, str(exc)
