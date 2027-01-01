"""Run one NPC dialogue turn: gather context, gate it, stream tokens and sentence audio.

The route owns HTTP only. This module owns the turn: it loads the campaign, profile,
speaking NPC and context eagerly (so a missing campaign or NPC raises before streaming
starts), builds the Spoiler-Gate-filtered prompt, and returns an iterator of typed events.
If voice synthesis fails mid-turn, one ``AudioErrorEvent`` is emitted, the rest of the
turn's audio is skipped, and text keeps streaming.
"""

import base64
import queue
import threading
from collections.abc import Iterator
from dataclasses import dataclass

from omen.campaigns import CampaignStore
from omen.entities import EntityStore
from omen.llm import LLMConfigStore, LLMProvider, LLMProviderError, is_local_model
from omen.models import NPCDialogueRequest
from omen.npc_context import SpoilerGateError as SpoilerGateError
from omen.npc_context import build_npc_dialogue_messages
from omen.system_profiles import SystemProfileRegistry
from omen.tts import SentenceChunker, TTSProvider, TTSProviderError, TTSProviderRegistry


@dataclass(frozen=True)
class TokenEvent:
    token: str


@dataclass(frozen=True)
class AudioEvent:
    seq: int
    text: str
    media_type: str
    data_base64: str
    provider: str
    voice_id: str


@dataclass(frozen=True)
class AudioErrorEvent:
    message: str


@dataclass(frozen=True)
class DoneEvent:
    model: str


@dataclass(frozen=True)
class ErrorEvent:
    message: str


TurnEvent = TokenEvent | AudioEvent | AudioErrorEvent | DoneEvent | ErrorEvent


def start_npc_turn(
    *,
    store: CampaignStore,
    entities: EntityStore,
    profiles: SystemProfileRegistry,
    llm_config: LLMConfigStore,
    llm: LLMProvider,
    tts: TTSProviderRegistry,
    campaign_slug: str,
    npc_slug: str,
    request: NPCDialogueRequest,
) -> Iterator[TurnEvent]:
    """Load and gate the turn's context now; return the lazy event stream.

    Raises ``CampaignNotFoundError``, ``EntityNotFoundError``,
    ``SystemProfileNotFoundError``, or ``SpoilerGateError`` before any event is
    produced.
    """
    campaign = store.get(campaign_slug)
    profile = profiles.get(campaign.system_profile)
    speaking_npc = entities.get_npc(campaign_slug, npc_slug)
    messages = build_npc_dialogue_messages(
        campaign=campaign,
        profile=profile,
        speaking_npc=speaking_npc,
        sessions=entities.list_session_details(campaign_slug),
        plot_threads=entities.list_plot_thread_details(campaign_slug),
        quests=entities.list_quest_details(campaign_slug),
        other_npcs=entities.list_npc_details(campaign_slug),
        prompt=request.prompt,
        history=request.history,
    )
    effective = llm_config.resolve(campaign.system_profile)
    api_base = effective.api_base if is_local_model(effective.npc_dialogue) else None
    voice = speaking_npc.voice

    def _events() -> Iterator[TurnEvent]:
        active_tts: tuple[str, TTSProvider] | None = None

        if request.stream_audio:
            try:
                active_tts = tts.resolve(voice.provider)
            except TTSProviderError as exc:
                yield AudioErrorEvent(str(exc))

        if active_tts is None:
            try:
                for token in llm.stream(effective.npc_dialogue, messages, api_base=api_base):
                    yield TokenEvent(token)
                yield DoneEvent(effective.npc_dialogue)
            except LLMProviderError as exc:
                yield ErrorEvent(str(exc))
            return

        provider_name, provider = active_tts
        out_q: queue.Queue[TurnEvent | None] = queue.Queue()
        tts_q: queue.Queue[tuple[str, threading.Event] | None] = queue.Queue()
        cancel = threading.Event()
        tts_failed = threading.Event()

        def _tts_worker() -> None:
            seq = 0
            while True:
                item = tts_q.get()
                if item is None:
                    break
                sentence, synthesized = item
                try:
                    if cancel.is_set() or tts_failed.is_set():
                        continue
                    try:
                        chunk = provider.synthesize(sentence, voice_id=voice.voice_id)
                    except TTSProviderError as exc:
                        tts_failed.set()
                        if not cancel.is_set():
                            out_q.put(AudioErrorEvent(str(exc)))
                        continue
                    if chunk.audio and not cancel.is_set():
                        out_q.put(
                            AudioEvent(
                                seq=seq,
                                text=sentence,
                                media_type=chunk.media_type,
                                data_base64=base64.b64encode(chunk.audio).decode("ascii"),
                                provider=provider_name,
                                voice_id=voice.voice_id,
                            )
                        )
                        seq += 1
                finally:
                    synthesized.set()

        tts_thread = threading.Thread(target=_tts_worker, daemon=True)

        def _llm_worker() -> None:
            chunker = SentenceChunker()
            try:
                for token in llm.stream(effective.npc_dialogue, messages, api_base=api_base):
                    if cancel.is_set():
                        return
                    out_q.put(TokenEvent(token))
                    if not tts_failed.is_set():
                        for sentence in chunker.push(token):
                            synthesized = threading.Event()
                            tts_q.put((sentence, synthesized))
                            # Brief grace window so fast TTS interleaves audio right after its
                            # sentence, while slow/blocking synthesis never stalls text tokens.
                            synthesized.wait(timeout=0.01)
                if not cancel.is_set() and not tts_failed.is_set():
                    tail = chunker.flush()
                    if tail:
                        tts_q.put((tail, threading.Event()))
                tts_q.put(None)
                tts_thread.join()
                if not cancel.is_set():
                    out_q.put(DoneEvent(effective.npc_dialogue))
            except LLMProviderError as exc:
                cancel.set()
                tts_q.put(None)
                tts_thread.join()
                out_q.put(ErrorEvent(str(exc)))
            finally:
                out_q.put(None)

        tts_thread.start()
        llm_thread = threading.Thread(target=_llm_worker, daemon=True)
        llm_thread.start()

        try:
            while True:
                event = out_q.get()
                if event is None:
                    break
                yield event
        finally:
            cancel.set()
            tts_q.put(None)

    return _events()
