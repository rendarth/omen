from collections.abc import Iterator
import base64
import json
import os
from pathlib import Path

from fastapi import FastAPI, File, HTTPException, Query, Request, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse

from omen.campaigns import (
    CampaignAlreadyExistsError,
    CampaignNotFoundError,
    CampaignStore,
)
from omen.entities import (
    EntityAlreadyExistsError,
    EntityNotFoundError,
    EntityStore,
)
from omen.llm import (
    LLMConfigStore,
    LLMMessage,
    LLMProvider,
    LLMProviderError,
    LiteLLMProvider,
    VALID_TASK_TIERS,
    is_local_model,
)
from omen.models import (
    CampaignCreate,
    CampaignDetail,
    CampaignSummary,
    EffectiveLLMConfig,
    LLMConfigResponse,
    LLMConfigUpdate,
    NPCDetail,
    NPCDialogueRequest,
    NPCSummary,
    NPCWrite,
    PlotThreadDetail,
    PlotThreadSummary,
    PlotThreadWrite,
    RulebookSearchResult,
    RulebookSummary,
    SessionDetail,
    SessionSummary,
    SessionWrite,
    SynthesisRequest,
    SynthesisResponse,
    SystemProfile,
    SystemProfileSwitchRequest,
)
from omen.rulebooks import (
    EmbeddingProvider,
    RulebookNotFoundError,
    RulebookStore,
    UnsupportedRulebookError,
)
from omen.spoiler_gate import (
    build_npc_dialogue_messages,
    build_plot_thread_synthesis_messages,
    build_session_synthesis_messages,
)
from omen.system_profiles import (
    SystemProfileNotFoundError,
    SystemProfileRegistry,
)
from omen.tts import (
    SentenceChunker,
    TTSProvider,
    TTSProviderError,
    TTSProviderRegistry,
)


def create_app(
    workspace_dir: Path | None = None,
    embedding_provider: EmbeddingProvider | None = None,
    llm_provider: LLMProvider | None = None,
    tts_provider: TTSProvider | TTSProviderRegistry | None = None,
) -> FastAPI:
    resolved_workspace = (
        workspace_dir
        if workspace_dir is not None
        else Path(os.environ.get("OMEN_WORKSPACE_DIR", "./workspace"))
    )
    store = CampaignStore(resolved_workspace)
    entities = EntityStore(store)
    profiles = SystemProfileRegistry()
    llm_config = LLMConfigStore(resolved_workspace)
    resolved_llm: LLMProvider = (
        llm_provider if llm_provider is not None else LiteLLMProvider()
    )
    if isinstance(tts_provider, TTSProviderRegistry):
        resolved_tts = tts_provider
    elif tts_provider is not None:
        resolved_tts = TTSProviderRegistry(providers={"local": tts_provider})
    else:
        resolved_tts = TTSProviderRegistry()
    rulebooks = RulebookStore(
        db_path=resolved_workspace / "rulebooks.db",
        embedding_provider=embedding_provider,
    )

    app = FastAPI(title="Omen", version="0.1.0")
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.get("/api/health")
    def health() -> dict[str, str]:
        return {"status": "ok"}

    @app.get("/api/tts/providers")
    def list_tts_providers() -> dict[str, list[str]]:
        return {"providers": resolved_tts.available_providers()}

    @app.get("/api/llm/config", response_model=LLMConfigResponse)
    def get_llm_config() -> LLMConfigResponse:
        return llm_config.get()

    @app.put("/api/llm/config", response_model=LLMConfigResponse)
    def update_llm_config(payload: LLMConfigUpdate) -> LLMConfigResponse:
        if payload.mode is not None and payload.mode not in {"cloud", "local"}:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="LLM mode must be 'cloud' or 'local'.",
            )
        if payload.global_overrides:
            unknown = set(payload.global_overrides) - VALID_TASK_TIERS
            if unknown:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail=f"Unknown LLM task tier(s): {', '.join(sorted(unknown))}",
                )
        if payload.profile_overrides:
            for profile_id, overrides in payload.profile_overrides.items():
                _require_profile(profile_id)
                unknown = set(overrides) - VALID_TASK_TIERS
                if unknown:
                    raise HTTPException(
                        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                        detail=f"Unknown LLM task tier(s) for '{profile_id}': {', '.join(sorted(unknown))}",
                    )
        return llm_config.update(payload)

    @app.get("/api/llm/config/effective", response_model=EffectiveLLMConfig)
    def get_effective_llm_config(
        system_profile: str = Query(default="generic", min_length=1),
    ) -> EffectiveLLMConfig:
        _require_profile(system_profile)
        return llm_config.resolve(system_profile)

    @app.get("/api/system-profiles", response_model=list[SystemProfile])
    def list_system_profiles() -> list[SystemProfile]:
        return profiles.list_all()

    def _require_profile(profile_id: str) -> SystemProfile:
        try:
            return profiles.get(profile_id)
        except SystemProfileNotFoundError as exc:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=str(exc),
            ) from exc

    @app.get("/api/system-profiles/{profile_id}", response_model=SystemProfile)
    def get_system_profile(profile_id: str) -> SystemProfile:
        return _require_profile(profile_id)

    @app.get(
        "/api/system-profiles/{profile_id}/rulebooks",
        response_model=list[RulebookSummary],
    )
    def list_rulebooks(profile_id: str) -> list[RulebookSummary]:
        _require_profile(profile_id)
        return rulebooks.list_by_profile(profile_id)

    @app.post(
        "/api/system-profiles/{profile_id}/rulebooks",
        response_model=RulebookSummary,
        status_code=status.HTTP_201_CREATED,
    )
    async def upload_rulebook(
        profile_id: str,
        file: UploadFile = File(...),
    ) -> RulebookSummary:
        _require_profile(profile_id)
        filename = file.filename or ""
        content_type = file.content_type or "application/octet-stream"
        data = await file.read()
        try:
            return rulebooks.ingest(
                system_profile=profile_id,
                filename=filename,
                content_type=content_type,
                data=data,
            )
        except UnsupportedRulebookError as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=str(exc),
            ) from exc

    @app.delete(
        "/api/system-profiles/{profile_id}/rulebooks/{rulebook_id}",
        status_code=status.HTTP_204_NO_CONTENT,
    )
    def delete_rulebook(profile_id: str, rulebook_id: str) -> None:
        _require_profile(profile_id)
        try:
            rulebooks.delete(profile_id, rulebook_id)
        except RulebookNotFoundError as exc:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=str(exc),
            ) from exc

    @app.get(
        "/api/system-profiles/{profile_id}/rulebooks/search",
        response_model=list[RulebookSearchResult],
    )
    def search_rulebooks(
        profile_id: str,
        q: str = Query(..., min_length=1),
        limit: int = Query(default=10, ge=1, le=50),
    ) -> list[RulebookSearchResult]:
        _require_profile(profile_id)
        return rulebooks.search(profile_id, q, limit=limit)

    @app.get("/api/campaigns", response_model=list[CampaignSummary])
    def list_campaigns() -> list[CampaignSummary]:
        return store.list_all()

    @app.post(
        "/api/campaigns",
        response_model=CampaignDetail,
        status_code=status.HTTP_201_CREATED,
    )
    def create_campaign(payload: CampaignCreate) -> CampaignDetail:
        try:
            return store.create(payload)
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=str(exc),
            ) from exc
        except CampaignAlreadyExistsError as exc:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=str(exc),
            ) from exc

    @app.get("/api/campaigns/{slug}", response_model=CampaignDetail)
    def get_campaign(slug: str) -> CampaignDetail:
        try:
            return store.get(slug)
        except CampaignNotFoundError as exc:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=str(exc),
            ) from exc

    @app.patch(
        "/api/campaigns/{slug}/system-profile",
        response_model=CampaignDetail,
    )
    def switch_campaign_system_profile(
        slug: str, payload: SystemProfileSwitchRequest
    ) -> CampaignDetail:
        if not payload.confirmed:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Explicit confirmation is required to switch a Campaign's System Profile.",
            )
        try:
            profiles.get(payload.system_profile)
            return store.switch_system_profile(slug, payload.system_profile)
        except (SystemProfileNotFoundError, CampaignNotFoundError) as exc:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=str(exc),
            ) from exc

    @app.exception_handler(CampaignNotFoundError)
    @app.exception_handler(EntityNotFoundError)
    def _handle_not_found(_request: Request, exc: Exception) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_404_NOT_FOUND,
            content={"detail": str(exc)},
        )

    @app.exception_handler(EntityAlreadyExistsError)
    def _handle_entity_conflict(
        _request: Request, exc: EntityAlreadyExistsError
    ) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_409_CONFLICT,
            content={"detail": str(exc)},
        )

    @app.get(
        "/api/campaigns/{slug}/sessions",
        response_model=list[SessionSummary],
    )
    def list_sessions(slug: str) -> list[SessionSummary]:
        return entities.list_sessions(slug)

    @app.post(
        "/api/campaigns/{slug}/sessions",
        response_model=SessionDetail,
        status_code=status.HTTP_201_CREATED,
    )
    def create_session(slug: str, payload: SessionWrite) -> SessionDetail:
        try:
            return entities.create_session(slug, payload)
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=str(exc),
            ) from exc

    @app.get(
        "/api/campaigns/{slug}/sessions/{session_slug}",
        response_model=SessionDetail,
    )
    def get_session(slug: str, session_slug: str) -> SessionDetail:
        return entities.get_session(slug, session_slug)

    @app.put(
        "/api/campaigns/{slug}/sessions/{session_slug}",
        response_model=SessionDetail,
    )
    def update_session(
        slug: str, session_slug: str, payload: SessionWrite
    ) -> SessionDetail:
        try:
            return entities.update_session(slug, session_slug, payload)
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=str(exc),
            ) from exc

    @app.delete(
        "/api/campaigns/{slug}/sessions/{session_slug}",
        status_code=status.HTTP_204_NO_CONTENT,
    )
    def delete_session(slug: str, session_slug: str) -> None:
        entities.delete_session(slug, session_slug)

    @app.get(
        "/api/campaigns/{slug}/npcs",
        response_model=list[NPCSummary],
    )
    def list_npcs(slug: str) -> list[NPCSummary]:
        return entities.list_npcs(slug)

    @app.post(
        "/api/campaigns/{slug}/npcs",
        response_model=NPCDetail,
        status_code=status.HTTP_201_CREATED,
    )
    def create_npc(slug: str, payload: NPCWrite) -> NPCDetail:
        try:
            return entities.create_npc(slug, payload)
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=str(exc),
            ) from exc

    @app.get(
        "/api/campaigns/{slug}/npcs/{npc_slug}",
        response_model=NPCDetail,
    )
    def get_npc(slug: str, npc_slug: str) -> NPCDetail:
        return entities.get_npc(slug, npc_slug)

    @app.put(
        "/api/campaigns/{slug}/npcs/{npc_slug}",
        response_model=NPCDetail,
    )
    def update_npc(slug: str, npc_slug: str, payload: NPCWrite) -> NPCDetail:
        try:
            return entities.update_npc(slug, npc_slug, payload)
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=str(exc),
            ) from exc

    @app.delete(
        "/api/campaigns/{slug}/npcs/{npc_slug}",
        status_code=status.HTTP_204_NO_CONTENT,
    )
    def delete_npc(slug: str, npc_slug: str) -> None:
        entities.delete_npc(slug, npc_slug)

    @app.get(
        "/api/campaigns/{slug}/plot-threads",
        response_model=list[PlotThreadSummary],
    )
    def list_plot_threads(slug: str) -> list[PlotThreadSummary]:
        return entities.list_plot_threads(slug)

    @app.post(
        "/api/campaigns/{slug}/plot-threads",
        response_model=PlotThreadDetail,
        status_code=status.HTTP_201_CREATED,
    )
    def create_plot_thread(
        slug: str, payload: PlotThreadWrite
    ) -> PlotThreadDetail:
        try:
            return entities.create_plot_thread(slug, payload)
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=str(exc),
            ) from exc

    @app.get(
        "/api/campaigns/{slug}/plot-threads/{thread_slug}",
        response_model=PlotThreadDetail,
    )
    def get_plot_thread(slug: str, thread_slug: str) -> PlotThreadDetail:
        return entities.get_plot_thread(slug, thread_slug)

    @app.put(
        "/api/campaigns/{slug}/plot-threads/{thread_slug}",
        response_model=PlotThreadDetail,
    )
    def update_plot_thread(
        slug: str, thread_slug: str, payload: PlotThreadWrite
    ) -> PlotThreadDetail:
        try:
            return entities.update_plot_thread(slug, thread_slug, payload)
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=str(exc),
            ) from exc

    @app.delete(
        "/api/campaigns/{slug}/plot-threads/{thread_slug}",
        status_code=status.HTTP_204_NO_CONTENT,
    )
    def delete_plot_thread(slug: str, thread_slug: str) -> None:
        entities.delete_plot_thread(slug, thread_slug)

    @app.post("/api/campaigns/{slug}/npcs/{npc_slug}/dialogue")
    def stream_npc_dialogue(
        slug: str,
        npc_slug: str,
        payload: NPCDialogueRequest,
    ) -> StreamingResponse:
        campaign = store.get(slug)
        profile = _require_profile(campaign.system_profile)
        speaking_npc = entities.get_npc(slug, npc_slug)
        all_sessions = [
            entities.get_session(slug, s.slug) for s in entities.list_sessions(slug)
        ]
        all_threads = [
            entities.get_plot_thread(slug, t.slug)
            for t in entities.list_plot_threads(slug)
        ]
        all_npcs = [entities.get_npc(slug, n.slug) for n in entities.list_npcs(slug)]

        messages = build_npc_dialogue_messages(
            campaign=campaign,
            profile=profile,
            speaking_npc=speaking_npc,
            sessions=all_sessions,
            plot_threads=all_threads,
            other_npcs=all_npcs,
            prompt=payload.prompt,
            history=payload.history,
        )
        effective = llm_config.resolve(campaign.system_profile)
        dialogue_api_base = (
            effective.api_base if is_local_model(effective.npc_dialogue) else None
        )

        def _event_stream() -> Iterator[str]:
            chunker = SentenceChunker() if payload.stream_audio else None
            seq = 0
            active_tts: tuple[str, TTSProvider] | None = None
            tts_failed = False

            if payload.stream_audio:
                try:
                    active_tts = resolved_tts.resolve(speaking_npc.voice.provider)
                except TTSProviderError as exc:
                    tts_failed = True
                    yield f"data: {json.dumps({'audio_error': str(exc)})}\n\n"

            def _emit_sentence_audio(sentence: str) -> Iterator[str]:
                nonlocal seq, tts_failed
                if active_tts is None or tts_failed:
                    return
                provider_name, provider = active_tts
                try:
                    chunk = provider.synthesize(
                        sentence, voice_id=speaking_npc.voice.voice_id
                    )
                    if chunk.audio:
                        audio_payload = {
                            "seq": seq,
                            "text": sentence,
                            "media_type": chunk.media_type,
                            "data_base64": base64.b64encode(chunk.audio).decode(
                                "ascii"
                            ),
                            "provider": provider_name,
                            "voice_id": speaking_npc.voice.voice_id,
                        }
                        seq += 1
                        yield f"data: {json.dumps({'audio': audio_payload})}\n\n"
                except TTSProviderError as exc:
                    tts_failed = True
                    yield f"data: {json.dumps({'audio_error': str(exc)})}\n\n"

            try:
                for token in resolved_llm.stream(
                    effective.npc_dialogue,
                    messages,
                    api_base=dialogue_api_base,
                ):
                    yield f"data: {json.dumps({'token': token})}\n\n"
                    if chunker is not None and not tts_failed:
                        for sentence in chunker.push(token):
                            yield from _emit_sentence_audio(sentence)
                if chunker is not None and not tts_failed:
                    tail = chunker.flush()
                    if tail:
                        yield from _emit_sentence_audio(tail)
                yield f"data: {json.dumps({'done': True, 'model': effective.npc_dialogue})}\n\n"
            except LLMProviderError as exc:
                yield f"data: {json.dumps({'error': str(exc)})}\n\n"

        return StreamingResponse(_event_stream(), media_type="text/event-stream")

    def _run_synthesis(
        system_profile: str,
        target: str,
        messages: list[LLMMessage],
    ) -> SynthesisResponse:
        effective = llm_config.resolve(system_profile)
        synth_api_base = (
            effective.api_base if is_local_model(effective.synthesis) else None
        )
        try:
            content = resolved_llm.complete(
                effective.synthesis,
                messages,
                api_base=synth_api_base,
            )
        except LLMProviderError as exc:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=str(exc),
            ) from exc
        return SynthesisResponse(
            target=target,
            model=effective.synthesis,
            content=content,
        )

    @app.post(
        "/api/campaigns/{slug}/sessions/{session_slug}/synthesize",
        response_model=SynthesisResponse,
    )
    def synthesize_session(
        slug: str,
        session_slug: str,
        payload: SynthesisRequest,
    ) -> SynthesisResponse:
        campaign = store.get(slug)
        profile = _require_profile(campaign.system_profile)
        session = entities.get_session(slug, session_slug)
        messages = build_session_synthesis_messages(
            campaign=campaign,
            profile=profile,
            session=session,
            target=payload.target,
            instructions=payload.instructions,
        )
        return _run_synthesis(campaign.system_profile, payload.target, messages)

    @app.post(
        "/api/campaigns/{slug}/plot-threads/{thread_slug}/synthesize",
        response_model=SynthesisResponse,
    )
    def synthesize_plot_thread(
        slug: str,
        thread_slug: str,
        payload: SynthesisRequest,
    ) -> SynthesisResponse:
        campaign = store.get(slug)
        profile = _require_profile(campaign.system_profile)
        thread = entities.get_plot_thread(slug, thread_slug)
        messages = build_plot_thread_synthesis_messages(
            campaign=campaign,
            profile=profile,
            thread=thread,
            target=payload.target,
            instructions=payload.instructions,
        )
        return _run_synthesis(campaign.system_profile, payload.target, messages)

    return app


app = create_app()
