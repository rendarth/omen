from types import SimpleNamespace
from typing import Any

import litellm
import pytest

from omen.llm import LiteLLMProvider, LLMMessage, LLMProviderError

_MESSAGES: list[LLMMessage] = [{"role": "user", "content": "Roll for initiative"}]


def _fake_completion_response(text: str) -> Any:
    return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=text))])


def _fake_stream_chunks(tokens: list[str]) -> list[Any]:
    return [
        SimpleNamespace(choices=[SimpleNamespace(delta=SimpleNamespace(content=t))]) for t in tokens
    ]


def test_openrouter_prefix_complete_routes_with_custom_provider(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    captured: dict[str, Any] = {}

    def fake_completion(**kwargs: Any) -> Any:
        captured.update(kwargs)
        return _fake_completion_response("Nat 20!")

    monkeypatch.setattr(litellm, "completion", fake_completion)
    provider = LiteLLMProvider()

    result = provider.complete("openrouter/anthropic/claude-sonnet-4", _MESSAGES)

    assert result == "Nat 20!"
    assert captured["model"] == "anthropic/claude-sonnet-4"
    assert captured["custom_llm_provider"] == "openrouter"
    assert captured["stream"] is False


def test_openrouter_prefix_stream_routes_with_custom_provider(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    captured: dict[str, Any] = {}

    def fake_completion(**kwargs: Any) -> Any:
        captured.update(kwargs)
        return _fake_stream_chunks(["Nat ", "20!"])

    monkeypatch.setattr(litellm, "completion", fake_completion)
    provider = LiteLLMProvider()

    tokens = list(provider.stream("openrouter/google/gemini-2.5-flash", _MESSAGES))

    assert tokens == ["Nat ", "20!"]
    assert captured["model"] == "google/gemini-2.5-flash"
    assert captured["custom_llm_provider"] == "openrouter"
    assert captured["stream"] is True


@pytest.mark.parametrize(
    ("raw_model", "expected_slug"),
    [
        ("OPENROUTER/anthropic/claude-sonnet-4", "anthropic/claude-sonnet-4"),
        ("  OpenRouter/openai/gpt-4o  ", "openai/gpt-4o"),
        ("openrouter/   meta-llama/llama-3.3-70b-instruct ", "meta-llama/llama-3.3-70b-instruct"),
    ],
)
def test_openrouter_prefix_case_and_whitespace_normalization(
    monkeypatch: pytest.MonkeyPatch,
    raw_model: str,
    expected_slug: str,
) -> None:
    captured: dict[str, Any] = {}

    def fake_completion(**kwargs: Any) -> Any:
        captured.update(kwargs)
        return _fake_completion_response("ok")

    monkeypatch.setattr(litellm, "completion", fake_completion)
    provider = LiteLLMProvider()

    provider.complete(raw_model, _MESSAGES)

    assert captured["model"] == expected_slug
    assert captured["custom_llm_provider"] == "openrouter"


@pytest.mark.parametrize("bad_model", ["openrouter/", "openrouter/   ", "  OPENROUTER/  "])
def test_openrouter_empty_slug_fails_fast_without_calling_litellm(
    monkeypatch: pytest.MonkeyPatch,
    bad_model: str,
) -> None:
    called = False

    def fail_if_called(**_kwargs: Any) -> Any:
        nonlocal called
        called = True
        return _fake_completion_response("unreachable")

    monkeypatch.setattr(litellm, "completion", fail_if_called)
    provider = LiteLLMProvider()

    with pytest.raises(LLMProviderError, match="cannot be empty"):
        provider.complete(bad_model, _MESSAGES)
    assert not called

    with pytest.raises(LLMProviderError, match="cannot be empty"):
        list(provider.stream(bad_model, _MESSAGES))
    assert not called


def test_bare_cloud_prefix_passes_through_without_openrouter(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    captured: dict[str, Any] = {}

    def fake_completion(**kwargs: Any) -> Any:
        captured.update(kwargs)
        return _fake_completion_response("direct")

    monkeypatch.setattr(litellm, "completion", fake_completion)
    monkeypatch.setenv("OPENROUTER_API_KEY", "sk-or-test")
    provider = LiteLLMProvider()

    result = provider.complete("anthropic/claude-sonnet-4-20250514", _MESSAGES)

    assert result == "direct"
    assert captured["model"] == "anthropic/claude-sonnet-4-20250514"
    assert "custom_llm_provider" not in captured


def test_non_openrouter_cloud_failure_appends_hint_when_openrouter_key_set(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def boom(**_kwargs: Any) -> Any:
        raise RuntimeError("missing anthropic key")

    monkeypatch.setattr(litellm, "completion", boom)
    monkeypatch.setenv("OPENROUTER_API_KEY", "sk-or-test")
    provider = LiteLLMProvider()

    with pytest.raises(LLMProviderError, match="openrouter/"):
        provider.complete("anthropic/claude-sonnet-4-20250514", _MESSAGES)

    with pytest.raises(LLMProviderError, match="openrouter/"):
        list(provider.stream("gemini/gemini-2.5-flash", _MESSAGES))


def test_no_openrouter_hint_without_key_or_for_local_or_openrouter_models(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def boom(**_kwargs: Any) -> Any:
        raise RuntimeError("upstream error")

    monkeypatch.setattr(litellm, "completion", boom)
    provider = LiteLLMProvider()

    # No OPENROUTER_API_KEY -> no hint
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
    with pytest.raises(LLMProviderError) as exc_no_key:
        provider.complete("anthropic/claude-sonnet-4-20250514", _MESSAGES)
    assert "openrouter/" not in str(exc_no_key.value)

    # Local model with OPENROUTER_API_KEY set -> no hint
    monkeypatch.setenv("OPENROUTER_API_KEY", "sk-or-test")
    with pytest.raises(LLMProviderError) as exc_local:
        provider.complete("ollama/llama3.1:8b", _MESSAGES)
    assert "openrouter/" not in str(exc_local.value)

    # Already an openrouter/ model -> no redundant hint
    with pytest.raises(LLMProviderError) as exc_or:
        provider.complete("openrouter/anthropic/claude-sonnet-4", _MESSAGES)
    assert "Hint:" not in str(exc_or.value)
