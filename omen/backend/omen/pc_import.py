"""PC sheet import (Markdown/JSON) and cross-campaign cloning helpers."""

import json
from typing import Any

from fastapi import HTTPException, status
from pydantic import ValidationError

from omen.campaigns import CampaignStore, split_frontmatter
from omen.entities import EntityStore
from omen.models import (
    PCCloneRequest,
    PCDetail,
    PCImportRequest,
    PCImportResponse,
    PCWrite,
)

_ALLOWED_PC_FIELDS = set(PCWrite.model_fields.keys())


def _build_import_response(
    *,
    pc: PCDetail,
    source_profile: str | None,
    target_profile: str | None,
) -> PCImportResponse:
    return PCImportResponse(
        pc=pc,
        profile_mismatch=bool(
            source_profile and target_profile and source_profile != target_profile
        ),
        source_profile=source_profile,
        target_profile=target_profile,
    )


def parse_pc_import(content: str, filename: str = "") -> tuple[PCWrite, str | None]:
    """Parse a JSON or Markdown-with-frontmatter character sheet into PCWrite."""
    stripped = content.strip()
    source_profile: str | None = None
    data: dict[str, Any] = {}

    if stripped.startswith("{") or filename.lower().endswith(".json"):
        try:
            parsed = json.loads(stripped)
        except json.JSONDecodeError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=f"Invalid JSON character sheet: {exc}",
            ) from exc
        if not isinstance(parsed, dict):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Imported JSON character sheet must be an object.",
            )
        data = parsed
        raw_profile = data.get("system_profile")
        if isinstance(raw_profile, str) and raw_profile.strip():
            source_profile = raw_profile.strip()
    else:
        try:
            fm, body = split_frontmatter(stripped)
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=f"Invalid YAML frontmatter: {exc}",
            ) from exc
        if isinstance(fm, dict):
            data = dict(fm)
            raw_profile = data.get("system_profile")
            if isinstance(raw_profile, str) and raw_profile.strip():
                source_profile = raw_profile.strip()
        body = body.strip()
        if not data.get("name"):
            for line in body.splitlines():
                if line.startswith("# "):
                    data["name"] = line[2:].strip()
                    break
        if not data.get("name") and filename:
            data["name"] = filename.rsplit(".", 1)[0].replace("-", " ").replace("_", " ").strip()
        if body and not data.get("notes"):
            data["notes"] = body

    if not data.get("name"):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Imported character sheet must include a character name.",
        )

    filtered = {k: v for k, v in data.items() if k in _ALLOWED_PC_FIELDS}
    try:
        pc_write = PCWrite.model_validate(filtered)
    except ValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"Invalid character sheet fields: {exc.errors()}",
        ) from exc
    return pc_write, source_profile


def clone_pc_into_campaign(
    *,
    entities: EntityStore,
    store: CampaignStore | None,
    target_campaign_slug: str,
    payload: PCCloneRequest,
) -> PCImportResponse:
    source_pc = entities.get_pc(payload.source_campaign_slug, payload.source_pc_slug)
    cloned = entities.create_pc(
        target_campaign_slug,
        PCWrite(
            name=source_pc.name,
            active=source_pc.active,
            level=source_pc.level,
            hp_current=source_pc.hp_current,
            hp_max=source_pc.hp_max,
            stats=dict(source_pc.stats),
            resources=dict(source_pc.resources),
            statuses=list(source_pc.statuses),
            inventory=source_pc.inventory,
            notes=source_pc.notes,
            dm_only_notes=source_pc.dm_only_notes,
        ),
    )
    source_profile: str | None = None
    target_profile: str | None = None
    if store is not None:
        source_profile = store.get(payload.source_campaign_slug).system_profile
        target_profile = store.get(target_campaign_slug).system_profile
    return _build_import_response(
        pc=cloned,
        source_profile=source_profile,
        target_profile=target_profile,
    )


def import_pc_into_campaign(
    *,
    entities: EntityStore,
    store: CampaignStore | None,
    target_campaign_slug: str,
    payload: PCImportRequest,
) -> PCImportResponse:
    pc_write, source_profile = parse_pc_import(payload.content, payload.filename)
    created = entities.create_pc(target_campaign_slug, pc_write)
    target_profile = store.get(target_campaign_slug).system_profile if store is not None else None
    return _build_import_response(
        pc=created,
        source_profile=source_profile,
        target_profile=target_profile,
    )
