import re
from datetime import UTC, datetime
from pathlib import Path
from typing import cast

import yaml

from omen.models import (
    CampaignCreate,
    CampaignDetail,
    CampaignSummary,
    CampaignUpdate,
    SynthesisRole,
    ToneConfig,
)

DEFAULT_SYSTEM_PROFILE = "generic"
CAMPAIGN_SUBDIRS = ("sessions", "npcs", "plot-threads", "quests")
_VALID_SYNTHESIS_ROLES: frozenset[str] = frozenset(
    {"session_synthesis", "hook_synthesis", "quest_thread_builder"}
)


def _parse_rulebook_ids(raw: object) -> list[str]:
    if not isinstance(raw, list):
        return []
    return [str(item).strip() for item in raw if str(item).strip()]


def parse_tone_config(raw: object) -> ToneConfig | None:
    """Parse a ToneConfig from YAML frontmatter, returning None if absent/invalid."""
    if not isinstance(raw, dict):
        return None
    raw_tags = raw.get("tags")
    tags = (
        [str(t).strip() for t in raw_tags if str(t).strip()] if isinstance(raw_tags, list) else []
    )
    vibe_note = str(raw.get("vibe_note") or "").strip()
    return ToneConfig(tags=tags, vibe_note=vibe_note)


def dump_tone_config(tone: ToneConfig) -> dict[str, object]:
    """Serialize a ToneConfig into a YAML-friendly dict."""
    return {
        "tags": [t.strip() for t in tone.tags if t.strip()],
        "vibe_note": tone.vibe_note.strip(),
    }


def _parse_synthesis_agents(raw: object) -> dict[SynthesisRole, str]:
    if not isinstance(raw, dict):
        return {}
    result: dict[SynthesisRole, str] = {}
    for key, value in raw.items():
        if key in _VALID_SYNTHESIS_ROLES and isinstance(value, str) and value.strip():
            result[cast(SynthesisRole, key)] = value.strip()
    return result


class CampaignAlreadyExistsError(Exception):
    pass


class CampaignNotFoundError(Exception):
    pass


def slugify(name: str, noun: str = "Campaign name") -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", name.strip().lower()).strip("-")
    if not slug:
        raise ValueError(f"{noun} must contain alphanumeric characters.")
    return slug


def _render_campaign_markdown(
    *,
    name: str,
    slug: str,
    description: str,
    system_profile: str,
    default_tone: ToneConfig,
    synthesis_agents: dict[SynthesisRole, str],
    rulebook_ids: list[str],
    created_at: str,
) -> str:
    meta: dict[str, object] = {
        "name": name,
        "slug": slug,
        "system_profile": system_profile,
        "default_tone": dump_tone_config(default_tone),
        "synthesis_agents": dict(synthesis_agents),
        "rulebook_ids": rulebook_ids,
        "created_at": created_at,
    }
    frontmatter = yaml.safe_dump(meta, sort_keys=False).strip()
    body = f"# {name}\n"
    if description.strip():
        body += f"\n{description.strip()}\n"
    return f"---\n{frontmatter}\n---\n\n{body}"


def split_frontmatter(raw: str) -> tuple[dict[str, object], str]:
    meta: dict[str, object] = {}
    body = raw
    if raw.startswith("---\n"):
        parts = raw.split("---", 2)
        if len(parts) == 3:
            loaded = yaml.safe_load(parts[1])
            if isinstance(loaded, dict):
                meta = loaded
            body = parts[2].lstrip("\n")
    return meta, body


def _parse_campaign_markdown(raw: str, fallback_slug: str) -> CampaignDetail:
    meta, body = split_frontmatter(raw)

    slug = str(meta.get("slug") or fallback_slug)
    name = str(meta.get("name") or slug)
    system_profile = str(meta.get("system_profile") or DEFAULT_SYSTEM_PROFILE)
    default_tone = parse_tone_config(meta.get("default_tone")) or ToneConfig()
    synthesis_agents = _parse_synthesis_agents(meta.get("synthesis_agents"))
    rulebook_ids = _parse_rulebook_ids(meta.get("rulebook_ids"))
    created_at = str(meta.get("created_at") or "")

    # Extract description from body lines after the H1 heading
    body_lines = [line.strip() for line in body.splitlines()]
    desc_lines = [line for line in body_lines if line and not line.startswith("# ")]
    description = "\n".join(desc_lines)

    return CampaignDetail(
        slug=slug,
        name=name,
        description=description,
        system_profile=system_profile,
        default_tone=default_tone,
        synthesis_agents=synthesis_agents,
        rulebook_ids=rulebook_ids,
        created_at=created_at,
        markdown=raw,
    )


class CampaignStore:
    def __init__(self, workspace_dir: Path) -> None:
        self._workspace_dir = workspace_dir

    def create(
        self,
        payload: CampaignCreate,
        *,
        system_profile: str | None = None,
        synthesis_agents: dict[SynthesisRole, str] | None = None,
        rulebook_ids: list[str] | None = None,
    ) -> CampaignDetail:
        cleaned_name = payload.name.strip()
        if not cleaned_name:
            raise ValueError("Campaign name cannot be blank.")
        slug = slugify(cleaned_name)
        self._workspace_dir.mkdir(parents=True, exist_ok=True)
        campaign_dir = self._workspace_dir / slug
        if campaign_dir.exists():
            raise CampaignAlreadyExistsError(f"Campaign '{slug}' already exists.")

        resolved_profile = system_profile or payload.system_profile or DEFAULT_SYSTEM_PROFILE
        resolved_agents = dict(synthesis_agents or payload.synthesis_agents or {})
        resolved_rulebook_ids = list(rulebook_ids or payload.rulebook_ids or [])
        created_at = datetime.now(UTC).isoformat()
        campaign_dir.mkdir(parents=True, exist_ok=False)
        for subdir in CAMPAIGN_SUBDIRS:
            (campaign_dir / subdir).mkdir(exist_ok=True)

        content = _render_campaign_markdown(
            name=cleaned_name,
            slug=slug,
            description=payload.description,
            system_profile=resolved_profile,
            default_tone=payload.default_tone,
            synthesis_agents=resolved_agents,
            rulebook_ids=resolved_rulebook_ids,
            created_at=created_at,
        )
        (campaign_dir / "campaign.md").write_text(content, encoding="utf-8")
        return _parse_campaign_markdown(content, fallback_slug=slug)

    def list_all(self) -> list[CampaignSummary]:
        campaigns: list[CampaignSummary] = []
        if not self._workspace_dir.exists():
            return campaigns
        for entry in sorted(self._workspace_dir.iterdir()):
            campaign_md = entry / "campaign.md"
            if entry.is_dir() and campaign_md.is_file():
                detail = _parse_campaign_markdown(
                    campaign_md.read_text(encoding="utf-8"),
                    fallback_slug=entry.name,
                )
                campaigns.append(
                    CampaignSummary(
                        slug=detail.slug,
                        name=detail.name,
                        description=detail.description,
                        system_profile=detail.system_profile,
                        default_tone=detail.default_tone,
                        synthesis_agents=detail.synthesis_agents,
                        rulebook_ids=detail.rulebook_ids,
                        created_at=detail.created_at,
                    )
                )
        return campaigns

    def _resolve_campaign_md(self, slug: str) -> Path:
        if "/" in slug or "\\" in slug or slug in (".", ".."):
            raise CampaignNotFoundError(f"Campaign '{slug}' not found.")
        workspace_root = self._workspace_dir.resolve()
        campaign_md = (self._workspace_dir / slug / "campaign.md").resolve()
        if not campaign_md.is_relative_to(workspace_root) or not campaign_md.is_file():
            raise CampaignNotFoundError(f"Campaign '{slug}' not found.")
        return campaign_md

    def get_campaign_dir(self, slug: str) -> Path:
        return self._resolve_campaign_md(slug).parent

    def get(self, slug: str) -> CampaignDetail:
        campaign_md = self._resolve_campaign_md(slug)
        return _parse_campaign_markdown(
            campaign_md.read_text(encoding="utf-8"),
            fallback_slug=slug,
        )

    def update(self, slug: str, payload: CampaignUpdate) -> CampaignDetail:
        campaign_md = self._resolve_campaign_md(slug)
        raw = campaign_md.read_text(encoding="utf-8")
        meta, body = split_frontmatter(raw)

        if payload.name is not None:
            cleaned_name = payload.name.strip()
            meta["name"] = cleaned_name
            lines = body.splitlines()
            for idx, line in enumerate(lines):
                if line.startswith("# "):
                    lines[idx] = f"# {cleaned_name}"
                    break
            body = "\n".join(lines) + ("\n" if body.endswith("\n") else "")

        if payload.description is not None:
            name_heading = str(meta.get("name") or slug)
            extra_idx = body.find("\n## ")
            extra_tail = body[extra_idx:] if extra_idx != -1 else ""
            new_body = f"# {name_heading}\n"
            if payload.description.strip():
                new_body += f"\n{payload.description.strip()}\n"
            if extra_tail:
                new_body += extra_tail
            body = new_body

        if payload.default_tone is not None:
            meta["default_tone"] = dump_tone_config(payload.default_tone)

        if payload.synthesis_agents is not None:
            merged_agents = _parse_synthesis_agents(meta.get("synthesis_agents"))
            merged_agents.update(payload.synthesis_agents)
            meta["synthesis_agents"] = dict(merged_agents)

        if payload.rulebook_ids is not None:
            meta["rulebook_ids"] = list(
                dict.fromkeys(str(rid).strip() for rid in payload.rulebook_ids if str(rid).strip())
            )

        frontmatter = yaml.safe_dump(meta, sort_keys=False).strip()
        updated_raw = f"---\n{frontmatter}\n---\n\n{body}"
        campaign_md.write_text(updated_raw, encoding="utf-8")
        return _parse_campaign_markdown(updated_raw, fallback_slug=slug)

    def switch_system_profile(
        self,
        slug: str,
        system_profile: str,
        *,
        synthesis_agents: dict[SynthesisRole, str] | None = None,
    ) -> CampaignDetail:
        campaign_md = self._resolve_campaign_md(slug)
        raw = campaign_md.read_text(encoding="utf-8")
        meta, body = split_frontmatter(raw)

        meta["system_profile"] = system_profile
        if synthesis_agents is not None:
            meta["synthesis_agents"] = dict(synthesis_agents)
        frontmatter = yaml.safe_dump(meta, sort_keys=False).strip()
        updated_raw = f"---\n{frontmatter}\n---\n\n{body}"
        campaign_md.write_text(updated_raw, encoding="utf-8")
        return _parse_campaign_markdown(updated_raw, fallback_slug=slug)
