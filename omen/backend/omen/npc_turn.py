"""Run one NPC dialogue turn: gather context, gate it, stream tokens and sentence audio.

The route owns HTTP only. This module owns the turn: it loads the campaign, profile,
speaking NPC and context eagerly (so a missing campaign or NPC raises before streaming
starts), builds the Spoiler-Gate-filtered prompt, and returns an iterator of typed events.
If voice synthesis fails mid-turn, one ``AudioErrorEvent`` is emitted, the rest of the
turn's audio is skipped, and text keeps streaming.
"""

import base64
from collections.abc import Iterator
from dataclasses import dataclass

from omen.campaigns import CampaignStore
from omen.entities import EntityStore
from omen.llm import LLMConfigStore, LLMProvider, LLMProviderError, is_local_model
from omen.models import NPCDialogueRequest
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

    Raises ``CampaignNotFoundError``, ``EntityNotFoundError`` or
    ``SystemProfileNotFoundError`` before any event is produced.
    """
    campaign = store.get(campaign_slug)
    profile = profiles.get(campaign.system_profile)
    speaking_npc = entities.get_npc(campaign_slug, npc_slug)
    messages = build_npc_dialogue_messages(
        campaign=campaign,
        profile=profile,
        speaking_npc=speaking_npc,
        sessions=[
            entities.get_session(campaign_slug, s.slug)
            for s in entities.list_sessions(campaign_slug)
        ],
        plot_threads=[
            entities.get_plot_thread(campaign_slug, t.slug)
            for t in entities.list_plot_threads(campaign_slug)
        ],
        other_npcs=[
            entities.get_npc(campaign_slug, n.slug) for n in entities.list_npcs(campaign_slug)
        ],
        prompt=request.prompt,
        history=request.history,
    )
    effective = llm_config.resolve(campaign.system_profile)
    api_base = effective.api_base if is_local_model(effective.npc_dialogue) else None
    voice = speaking_npc.voice

    def _events() -> Iterator[TurnEvent]:
        chunker = SentenceChunker() if request.stream_audio else None
        active_tts: tuple[str, TTSProvider] | None = None
        seq = 0
        tts_failed = False

        if request.stream_audio:
            try:
                active_tts = tts.resolve(voice.provider)
            except TTSProviderError as exc:
                tts_failed = True
                yield AudioErrorEvent(str(exc))

        def _audio_for(sentence: str) -> Iterator[TurnEvent]:
            nonlocal seq, tts_failed
            if active_tts is None or tts_failed:
                return
            provider_name, provider = active_tts
            try:
                chunk = provider.synthesize(sentence, voice_id=voice.voice_id)
            except TTSProviderError as exc:
                tts_failed = True
                yield AudioErrorEvent(str(exc))
                return
            if chunk.audio:
                event = AudioEvent(
                    seq=seq,
                    text=sentence,
                    media_type=chunk.media_type,
                    data_base64=base64.b64encode(chunk.audio).decode("ascii"),
                    provider=provider_name,
                    voice_id=voice.voice_id,
                )
                seq += 1
                yield event

        try:
            for token in llm.stream(effective.npc_dialogue, messages, api_base=api_base):
                yield TokenEvent(token)
                if chunker is not None and not tts_failed:
                    for sentence in chunker.push(token):
                        yield from _audio_for(sentence)
            if chunker is not None and not tts_failed:
                tail = chunker.flush()
                if tail:
                    yield from _audio_for(tail)
            yield DoneEvent(effective.npc_dialogue)
        except LLMProviderError as exc:
            yield ErrorEvent(str(exc))

    return _events()
