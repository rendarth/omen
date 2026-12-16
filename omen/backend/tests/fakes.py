from collections.abc import Iterator
from dataclasses import dataclass

from omen.llm import LLMMessage


@dataclass
class RecordedCall:
    model: str
    messages: list[LLMMessage]
    api_base: str | None
    streamed: bool


class FakeLLMProvider:
    def __init__(self, tokens: list[str] | None = None) -> None:
        self.tokens = tokens or ["Hello", " traveler", "."]
        self.calls: list[RecordedCall] = []

    def complete(
        self,
        model: str,
        messages: list[LLMMessage],
        *,
        api_base: str | None = None,
        temperature: float = 0.7,
    ) -> str:
        self.calls.append(
            RecordedCall(
                model=model,
                messages=list(messages),
                api_base=api_base,
                streamed=False,
            )
        )
        return "".join(self.tokens)

    def stream(
        self,
        model: str,
        messages: list[LLMMessage],
        *,
        api_base: str | None = None,
        temperature: float = 0.7,
    ) -> Iterator[str]:
        self.calls.append(
            RecordedCall(
                model=model,
                messages=list(messages),
                api_base=api_base,
                streamed=True,
            )
        )
        yield from self.tokens
