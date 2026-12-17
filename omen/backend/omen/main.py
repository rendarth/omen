import json
import os
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import TypeVar

from fastapi import FastAPI, File, HTTPException, Query, Request, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse

from omen.adhoc import register_adhoc_routes
from omen.campaigns import (
    CampaignAlreadyExistsError,
    CampaignNotFoundError,
    CampaignStore,
)
from omen.credentials import CredentialsStore
from omen.dice import (
    DiceAppendRequest,
    DiceNotationError,
    DiceRng,
    DiceRollRequest,
    DiceRollResponse,
    format_roll_markdown,
    roll_expression,
)
from omen.entities import (
    EntityAlreadyExistsError,
    EntityNotFoundError,
    EntityStore,
)
from omen.llm import (
    LiteLLMProvider,
    LLMConfigStore,
    LLMProvider,
    LLMProviderError,
)
from omen.models import (
    CampaignCreate,
    CampaignDetail,
    CampaignSummary,
    EffectiveLLMConfig,
    GenerateNextSessionRequest,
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
from omen.npc_difficulty import apply_npc_difficulty, register_npc_difficulty_routes
from omen.npc_turn import (
    AudioErrorEvent,
    AudioEvent,
    DoneEvent,
    ErrorEvent,
    SpoilerGateError,
    TokenEvent,
    TurnEvent,
    start_npc_turn,
)
from omen.pc_routes import register_pc_routes
from omen.routes_settings import build_settings_router
from omen.rulebooks import (
    EmbeddingProvider,
    RulebookNotFoundError,
    RulebookStore,
    UnsupportedRulebookError,
)
from omen.session_generation import generate_next_session as run_generate_next_session
from omen.synthesis_turn import (
    run_plot_thread_synthesis,
    run_session_synthesis,
)
from omen.system_profiles import (
    SystemProfileNotFoundError,
    SystemProfileRegistry,
)
from omen.tts import TTSConfigStore, TTSProvider, TTSProviderRegistry


def _event_payload(event: TurnEvent) -> dict[str, object]:
    """Wire format of one NPC turn event (the frontend's ``streamNPCDialogue`` decodes it)."""
    match event:
        case TokenEvent(token):
            return {"token": token}
        case AudioEvent():
            return {
                "audio": {
                    "seq": event.seq,
                    "text": event.text,
                    "media_type": event.media_type,
                    "data_base64": event.data_base64,
                    "provider": event.provider,
                    "voice_id": event.voice_id,
                }
            }
        case AudioErrorEvent(message):
            return {"audio_error": message}
        case DoneEvent(model):
            return {"done": True, "model": model}
        case ErrorEvent(message):
            return {"error": message}


def _sse(events: Iterator[TurnEvent]) -> Iterator[str]:
    for event in events:
        yield f"data: {json.dumps(_event_payload(event))}\n\n"


_S = TypeVar("_S")
_D = TypeVar("_D")
_W = TypeVar("_W")


@contextmanager
def _unprocessable() -> Iterator[None]:
    """Report a ``ValueError`` from the store as a 422 response."""
    try:
        yield
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc


def _register_entity_routes(
    app: FastAPI,
    *,
    path: str,
    summary: type[_S],
    detail: type[_D],
    write: type[_W],
    list_: Callable[[str], list[_S]],
    create: Callable[[str, _W], _D],
    get: Callable[[str, str], _D],
    update: Callable[[str, str, _W], _D],
    delete: Callable[[str, str], None],
) -> None:
    """Register list/create/get/update/delete routes for one Entity kind."""
    base = f"/api/campaigns/{{slug}}/{path}"
    item = f"{base}/{{item_slug}}"

    def list_route(slug: str) -> list[_S]:
        return list_(slug)

    def create_route(slug: str, payload: _W) -> _D:
        with _unprocessable():
            return create(slug, payload)

    def get_route(slug: str, item_slug: str) -> _D:
        return get(slug, item_slug)

    def update_route(slug: str, item_slug: str, payload: _W) -> _D:
        with _unprocessable():
            return update(slug, item_slug, payload)

    def delete_route(slug: str, item_slug: str) -> None:
        delete(slug, item_slug)

    # FastAPI reads the payload type from annotations; set it per kind.
    create_route.__annotations__["payload"] = write
    update_route.__annotations__["payload"] = write

    app.get(base, response_model=list[summary])(list_route)  # type: ignore[valid-type]  # model chosen per Entity kind
    app.post(base, response_model=detail, status_code=status.HTTP_201_CREATED)(create_route)
    app.get(item, response_model=detail)(get_route)
    app.put(item, response_model=detail)(update_route)
    app.delete(item, status_code=status.HTTP_204_NO_CONTENT)(delete_route)


def create_app(
    workspace_dir: Path | None = None,
    embedding_provider: EmbeddingProvider | None = None,
    llm_provider: LLMProvider | None = None,
    tts_provider: TTSProvider | TTSProviderRegistry | None = None,
    dice_rng: DiceRng | None = None,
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
    tts_config = TTSConfigStore(resolved_workspace)
    credentials = CredentialsStore(resolved_workspace)
    # Promote stored keys into the process environment so LiteLLM and cloud TTS
    # adapters (which read env vars as fallback) pick them up. Stored keys never
    # overwrite an existing out-of-band env var.
    credentials.sync_to_env()
    resolved_llm: LLMProvider = llm_provider if llm_provider is not None else LiteLLMProvider()
    if isinstance(tts_provider, TTSProviderRegistry):
        resolved_tts = tts_provider
    elif tts_provider is not None:
        resolved_tts = TTSProviderRegistry(providers={"local": tts_provider})
    else:
        resolved_tts = TTSProviderRegistry(tts_config=tts_config)
    rulebooks = RulebookStore(
        db_path=resolved_workspace / "rulebooks.db",
        embedding_provider=embedding_provider,
    )

    app = FastAPI(title="Omen", version="0.1.0")
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[
            "http://localhost:5173",
            "http://127.0.0.1:5173",
            "http://10.10.1.65:5173",
        ],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.get("/api/health")
    def health() -> dict[str, str]:
        return {"status": "ok"}

    @app.post("/api/dice/roll", response_model=DiceRollResponse)
    def roll_dice(payload: DiceRollRequest) -> DiceRollResponse:
        if payload.append_to_session and (not payload.campaign_id or not payload.session_id):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="campaign_id and session_id are required when append_to_session is true.",
            )
        try:
            result = roll_expression(payload.expression, label=payload.label, rng=dice_rng)
        except DiceNotationError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=str(exc),
            ) from exc

        if payload.append_to_session and payload.campaign_id and payload.session_id:
            entities.append_session_play_log(
                payload.campaign_id,
                payload.session_id,
                format_roll_markdown(result),
            )
            result = result.model_copy(update={"appended_to_session": True})

        return result

    @app.post("/api/dice/append", response_model=DiceRollResponse)
    def append_dice_roll(payload: DiceAppendRequest) -> DiceRollResponse:
        entities.append_session_play_log(
            payload.campaign_id,
            payload.session_id,
            format_roll_markdown(payload.roll),
        )
        return payload.roll.model_copy(update={"appended_to_session": True})

    @app.get("/api/tts/providers")
    def list_tts_providers() -> dict[str, list[str]]:
        return {"providers": resolved_tts.available_providers()}

    @app.get("/api/llm/config", response_model=LLMConfigResponse)
    def get_llm_config() -> LLMConfigResponse:
        return llm_config.get()

    @app.put("/api/llm/config", response_model=LLMConfigResponse)
    def update_llm_config(payload: LLMConfigUpdate) -> LLMConfigResponse:
        if payload.profile_overrides:
            for profile_id in payload.profile_overrides:
                _require_profile(profile_id)
        return llm_config.update(payload)

    @app.get("/api/llm/config/effective", response_model=EffectiveLLMConfig)
    def get_effective_llm_config(
        system_profile: str = Query(default="generic", min_length=1),
    ) -> EffectiveLLMConfig:
        _require_profile(system_profile)
        return llm_config.resolve(system_profile)

    app.include_router(build_settings_router(credentials, llm_config, tts_config))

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
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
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
    @app.exception_handler(SystemProfileNotFoundError)
    def _handle_not_found(_request: Request, exc: Exception) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_404_NOT_FOUND,
            content={"detail": str(exc)},
        )

    @app.exception_handler(EntityAlreadyExistsError)
    def _handle_entity_conflict(_request: Request, exc: EntityAlreadyExistsError) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_409_CONFLICT,
            content={"detail": str(exc)},
        )

    @app.exception_handler(SpoilerGateError)
    def _handle_spoiler_gate(_request: Request, exc: SpoilerGateError) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_403_FORBIDDEN,
            content={"detail": str(exc)},
        )

    @app.exception_handler(LLMProviderError)
    def _handle_llm_provider_error(_request: Request, exc: LLMProviderError) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_502_BAD_GATEWAY,
            content={"detail": str(exc)},
        )

    _register_entity_routes(
        app,
        path="sessions",
        summary=SessionSummary,
        detail=SessionDetail,
        write=SessionWrite,
        list_=entities.list_sessions,
        create=entities.create_session,
        get=entities.get_session,
        update=entities.update_session,
        delete=entities.delete_session,
    )
    register_npc_difficulty_routes(app, store=store, profiles=profiles)

    def _npc_profile(slug: str) -> SystemProfile:
        return profiles.get(store.get(slug).system_profile)

    _register_entity_routes(
        app,
        path="npcs",
        summary=NPCSummary,
        detail=NPCDetail,
        write=NPCWrite,
        list_=entities.list_npcs,
        create=lambda slug, payload: entities.create_npc(
            slug, apply_npc_difficulty(payload, _npc_profile(slug))
        ),
        get=entities.get_npc,
        update=lambda slug, npc_slug, payload: entities.update_npc(
            slug, npc_slug, apply_npc_difficulty(payload, _npc_profile(slug))
        ),
        delete=entities.delete_npc,
    )
    _register_entity_routes(
        app,
        path="plot-threads",
        summary=PlotThreadSummary,
        detail=PlotThreadDetail,
        write=PlotThreadWrite,
        list_=entities.list_plot_threads,
        create=entities.create_plot_thread,
        get=entities.get_plot_thread,
        update=entities.update_plot_thread,
        delete=entities.delete_plot_thread,
    )
    register_pc_routes(app, entities)
    register_adhoc_routes(app, store, entities, profiles, dice_rng=dice_rng)

    @app.post("/api/campaigns/{slug}/npcs/{npc_slug}/dialogue")
    def stream_npc_dialogue(
        slug: str,
        npc_slug: str,
        payload: NPCDialogueRequest,
    ) -> StreamingResponse:
        turn = start_npc_turn(
            store=store,
            entities=entities,
            profiles=profiles,
            llm_config=llm_config,
            llm=resolved_llm,
            tts=resolved_tts,
            campaign_slug=slug,
            npc_slug=npc_slug,
            request=payload,
        )
        return StreamingResponse(_sse(turn), media_type="text/event-stream")

    @app.post(
        "/api/campaigns/{slug}/sessions/{session_slug}/synthesize",
        response_model=SynthesisResponse,
    )
    def synthesize_session(
        slug: str,
        session_slug: str,
        payload: SynthesisRequest,
    ) -> SynthesisResponse:
        return run_session_synthesis(
            store=store,
            entities=entities,
            profiles=profiles,
            llm_config=llm_config,
            llm=resolved_llm,
            campaign_slug=slug,
            session_slug=session_slug,
            request=payload,
        )

    @app.post(
        "/api/campaigns/{slug}/plot-threads/{thread_slug}/synthesize",
        response_model=SynthesisResponse,
    )
    def synthesize_plot_thread(
        slug: str,
        thread_slug: str,
        payload: SynthesisRequest,
    ) -> SynthesisResponse:
        return run_plot_thread_synthesis(
            store=store,
            entities=entities,
            profiles=profiles,
            llm_config=llm_config,
            llm=resolved_llm,
            campaign_slug=slug,
            thread_slug=thread_slug,
            request=payload,
        )

    @app.post(
        "/api/campaigns/{slug}/sessions/generate-next-session",
        response_model=SessionDetail,
        status_code=status.HTTP_201_CREATED,
    )
    def generate_next_session(
        slug: str,
        payload: GenerateNextSessionRequest,
    ) -> SessionDetail:
        """Generate a draft next Session from the previous Session and active Plot Threads."""
        try:
            return run_generate_next_session(
                store=store,
                entities=entities,
                profiles=profiles,
                llm_config=llm_config,
                llm=resolved_llm,
                campaign_slug=slug,
                request=payload,
            )
        except SystemProfileNotFoundError as exc:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=str(exc),
            ) from exc
        except LLMProviderError as exc:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=str(exc),
            ) from exc

    return app


app = create_app()
