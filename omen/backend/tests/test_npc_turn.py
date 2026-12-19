"""NPC turn behaviour, tested through ``start_npc_turn`` with fake LLM and TTS adapters."""

import threading
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from omen.campaigns import CampaignStore
from omen.entities import EntityNotFoundError, EntityStore
from omen.llm import LLMConfigStore, LLMMessage, LLMProviderError
from omen.main import create_app
from omen.models import CampaignCreate, NPCDialogueRequest, NPCVoiceConfig, NPCWrite
from omen.npc_context import SpoilerGateError
from omen.npc_turn import (
    AudioErrorEvent,
    AudioEvent,
    DoneEvent,
    ErrorEvent,
    TokenEvent,
    TurnEvent,
    start_npc_turn,
)
from omen.system_profiles import SystemProfileRegistry
from omen.tts import AudioChunk, TTSProvider, TTSProviderError, TTSProviderRegistry


class FakeLLM:
    def __init__(self, tokens: list[str], fail_after: int | None = None) -> None:
        self.tokens = tokens
        self.fail_after = fail_after
        self.messages: list[LLMMessage] = []

    def complete(self, model: str, messages: list[LLMMessage], **_: object) -> str:
        return "".join(self.tokens)

    def stream(self, model: str, messages: list[LLMMessage], **_: object) -> Iterator[str]:
        self.messages = messages
        for i, token in enumerate(self.tokens):
            if self.fail_after is not None and i == self.fail_after:
                raise LLMProviderError("llm down")
            yield token


class FakeTTS:
    def __init__(self, fail_on_call: int | None = None) -> None:
        self.fail_on_call = fail_on_call
        self.texts: list[str] = []

    def synthesize(self, text: str, *, voice_id: str = "") -> AudioChunk:
        if self.fail_on_call == len(self.texts):
            self.texts.append(text)
            raise TTSProviderError("voice down")
        self.texts.append(text)
        return AudioChunk(audio=f"{voice_id}:{text}".encode())


class Rig:
    def __init__(
        self, tmp_path: Path, llm: FakeLLM, tts: TTSProvider, provider: str = "local"
    ) -> None:
        self.store = CampaignStore(tmp_path / "workspace")
        self.entities = EntityStore(self.store)
        self.profiles = SystemProfileRegistry()
        self.llm_config = LLMConfigStore(tmp_path / "workspace")
        self.llm = llm
        self.tts_registry = TTSProviderRegistry(providers={"local": tts})
        self.campaign = self.store.create(CampaignCreate(name="Sunken Crown"))
        self.entities.create_npc(
            self.campaign.slug,
            NPCWrite(name="Mira", voice=NPCVoiceConfig(provider=provider, voice_id="v1")),
        )

    def run(self, *, stream_audio: bool, npc_slug: str = "mira") -> list[TurnEvent]:
        return list(
            start_npc_turn(
                store=self.store,
                entities=self.entities,
                profiles=self.profiles,
                llm_config=self.llm_config,
                llm=self.llm,
                tts=self.tts_registry,
                campaign_slug=self.campaign.slug,
                npc_slug=npc_slug,
                request=NPCDialogueRequest(prompt="Hi", stream_audio=stream_audio),
            )
        )


def test_text_only_turn_streams_tokens_then_done(tmp_path: Path) -> None:
    rig = Rig(tmp_path, FakeLLM(["Hello", " there", "."]), FakeTTS())
    events = rig.run(stream_audio=False)
    assert [e for e in events if isinstance(e, TokenEvent)] == [
        TokenEvent("Hello"),
        TokenEvent(" there"),
        TokenEvent("."),
    ]
    assert isinstance(events[-1], DoneEvent)
    assert not any(isinstance(e, AudioEvent) for e in events)
    assert "Mira" in rig.llm.messages[0]["content"]


def test_audio_is_emitted_per_sentence_in_order_with_voice(tmp_path: Path) -> None:
    tts = FakeTTS()
    rig = Rig(tmp_path, FakeLLM(["One.", " Two.", " Three"]), tts)
    audio = [e for e in rig.run(stream_audio=True) if isinstance(e, AudioEvent)]
    assert [a.seq for a in audio] == [0, 1, 2]
    assert [a.text for a in audio] == ["One.", "Two.", "Three"]
    assert {a.voice_id for a in audio} == {"v1"}
    assert {a.provider for a in audio} == {"local"}


class BlockingTTS:
    def __init__(self) -> None:
        self.started = threading.Event()
        self.release = threading.Event()
        self.timed_out = False
        self.texts: list[str] = []

    def synthesize(self, text: str, *, voice_id: str = "") -> AudioChunk:
        self.texts.append(text)
        self.started.set()
        if not self.release.wait(timeout=0.5):
            self.timed_out = True
        return AudioChunk(audio=f"{voice_id}:{text}".encode())


def test_slow_tts_does_not_block_token_streaming(tmp_path: Path) -> None:
    tts = BlockingTTS()
    rig = Rig(tmp_path, FakeLLM(["One.", " Two.", " Three."]), tts)
    stream = start_npc_turn(
        store=rig.store,
        entities=rig.entities,
        profiles=rig.profiles,
        llm_config=rig.llm_config,
        llm=rig.llm,
        tts=rig.tts_registry,
        campaign_slug=rig.campaign.slug,
        npc_slug="mira",
        request=NPCDialogueRequest(prompt="Hi", stream_audio=True),
    )

    tokens_before_release: list[str] = []
    events: list[TurnEvent] = []
    for event in stream:
        events.append(event)
        if isinstance(event, TokenEvent) and not tts.release.is_set():
            tokens_before_release.append(event.token)
            if len(tokens_before_release) == 3:
                tts.release.set()

    assert not tts.timed_out
    assert tokens_before_release == ["One.", " Two.", " Three."]
    audio = [e for e in events if isinstance(e, AudioEvent)]
    assert [a.seq for a in audio] == [0, 1, 2]
    assert [a.text for a in audio] == ["One.", "Two.", "Three."]
    assert isinstance(events[-1], DoneEvent)


def test_tts_failure_emits_one_audio_error_and_text_keeps_streaming(tmp_path: Path) -> None:
    tts = FakeTTS(fail_on_call=1)
    rig = Rig(tmp_path, FakeLLM(["One.", " Two.", " Three.", " Four."]), tts)
    events = rig.run(stream_audio=True)
    assert len([e for e in events if isinstance(e, AudioErrorEvent)]) == 1
    assert len([e for e in events if isinstance(e, AudioEvent)]) == 1
    assert [e.token for e in events if isinstance(e, TokenEvent)] == [
        "One.",
        " Two.",
        " Three.",
        " Four.",
    ]
    assert isinstance(events[-1], DoneEvent)
    assert len(tts.texts) == 2  # no synthesis attempts after the failure


def test_unknown_tts_provider_errors_first_and_text_continues(tmp_path: Path) -> None:
    rig = Rig(tmp_path, FakeLLM(["Hi."]), FakeTTS(), provider="nope")
    events = rig.run(stream_audio=True)
    assert isinstance(events[0], AudioErrorEvent)
    assert events[1:] == [TokenEvent("Hi."), DoneEvent(events[-1].model)]  # type: ignore[union-attr]


def test_llm_failure_ends_turn_with_error_and_no_done(tmp_path: Path) -> None:
    rig = Rig(tmp_path, FakeLLM(["a", "b", "c"], fail_after=1), FakeTTS())
    events = rig.run(stream_audio=False)
    assert events == [TokenEvent("a"), ErrorEvent("llm down")]


def test_missing_npc_raises_before_any_event_is_produced(tmp_path: Path) -> None:
    rig = Rig(tmp_path, FakeLLM(["x"]), FakeTTS())
    with pytest.raises(EntityNotFoundError):
        start_npc_turn(
            store=rig.store,
            entities=rig.entities,
            profiles=rig.profiles,
            llm_config=rig.llm_config,
            llm=rig.llm,
            tts=rig.tts_registry,
            campaign_slug=rig.campaign.slug,
            npc_slug="ghost",
            request=NPCDialogueRequest(prompt="Hi"),
        )


def test_dm_only_speaking_npc_raises_spoiler_gate_error_before_streaming(tmp_path: Path) -> None:
    llm = FakeLLM(["x"])
    tts = FakeTTS()
    rig = Rig(tmp_path, llm, tts)
    rig.entities.create_npc(
        rig.campaign.slug,
        NPCWrite(name="Shadow", visibility="dm-only"),
    )
    with pytest.raises(SpoilerGateError, match="Spoiler Gate"):
        start_npc_turn(
            store=rig.store,
            entities=rig.entities,
            profiles=rig.profiles,
            llm_config=rig.llm_config,
            llm=llm,
            tts=rig.tts_registry,
            campaign_slug=rig.campaign.slug,
            npc_slug="shadow",
            request=NPCDialogueRequest(prompt="Hi", stream_audio=True),
        )
    assert llm.messages == []
    assert tts.texts == []


@pytest.mark.parametrize("visibility", ["dm-only", "npc:mira"])
def test_dialogue_endpoint_returns_403_for_hidden_speaking_npc(
    tmp_path: Path, visibility: str
) -> None:
    llm = FakeLLM(["Hello."])
    tts = FakeTTS()
    app = create_app(
        workspace_dir=tmp_path / "workspace",
        llm_provider=llm,
        tts_provider=tts,
    )
    client = TestClient(app)
    campaign = client.post("/api/campaigns", json={"name": "Sunken Crown"}).json()
    slug = campaign["slug"]
    npc = client.post(
        f"/api/campaigns/{slug}/npcs",
        json={"name": "Shadow", "visibility": visibility},
    ).json()

    resp = client.post(
        f"/api/campaigns/{slug}/npcs/{npc['slug']}/dialogue",
        json={"prompt": "Who are you?", "stream_audio": True},
    )
    assert resp.status_code == 403
    body = resp.json()
    assert "detail" in body
    assert "Spoiler Gate" in body["detail"]
    assert llm.messages == []
    assert tts.texts == []


def test_attached_sourcebooks_are_dm_only_and_excluded_from_npc_dialogue(tmp_path: Path) -> None:
    """Spoiler Gate (ADR-0002): Sourcebooks and Adventure Rails never leak into NPC dialogue."""
    fake_llm = FakeLLM(["Hello, traveler."])
    app = create_app(workspace_dir=tmp_path / "workspace", llm_provider=fake_llm)
    client = TestClient(app)

    secret_phrase = "LORD_MALAKOR_IS_THE_SECRET_LICH_IN_CHAPTER_4"
    book = client.post(
        "/api/sourcebooks",
        files={"file": ("adventure.txt", f"Secret twist: {secret_phrase}".encode(), "text/plain")},
        data={"tags": ["Adventure"]},
    ).json()
    assert book["visibility"] == "dm-only"

    camp = client.post(
        "/api/campaigns",
        json={"name": "Spoiler Gate Test", "system_profile": "generic"},
    ).json()
    slug = camp["slug"]

    # Attach to both System Profile and Campaign
    assert client.post(f"/api/system-profiles/generic/sourcebooks/{book['id']}").status_code == 200
    assert client.post(f"/api/campaigns/{slug}/sourcebooks/{book['id']}").status_code == 200

    # Verify search results also carry dm-only visibility
    hits = client.get(f"/api/campaigns/{slug}/sourcebooks/search", params={"q": "MALAKOR"}).json()
    assert hits and hits[0]["visibility"] == "dm-only"

    # Create a public NPC and run a live NPC dialogue turn
    npc = client.post(
        f"/api/campaigns/{slug}/npcs",
        json={"name": "Innkeeper Mara", "role": "Innkeeper", "visibility": "public"},
    ).json()
    resp = client.post(
        f"/api/campaigns/{slug}/npcs/{npc['slug']}/dialogue",
        json={"prompt": "Who is the real villain?"},
    )
    assert resp.status_code == 200

    sent_text = "\n".join(msg["content"] for msg in fake_llm.messages)
    assert secret_phrase not in sent_text
    assert "adventure.txt" not in sent_text
