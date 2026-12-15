from datetime import datetime, timezone
from pathlib import Path
import re
import yaml

from omen.models import CampaignCreate, CampaignDetail, CampaignSummary

DEFAULT_SYSTEM_PROFILE = "generic"
CAMPAIGN_SUBDIRS = ("sessions", "npcs", "plot-threads")


class CampaignAlreadyExistsError(Exception):
    pass


class CampaignNotFoundError(Exception):
    pass


def slugify(name: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", name.strip().lower()).strip("-")
    if not slug:
        raise ValueError("Campaign name must contain alphanumeric characters.")
    return slug


def _render_campaign_markdown(
    *,
    name: str,
    slug: str,
    description: str,
    system_profile: str,
    created_at: str,
) -> str:
    frontmatter = yaml.safe_dump(
        {
            "name": name,
            "slug": slug,
            "system_profile": system_profile,
            "created_at": created_at,
        },
        sort_keys=False,
    ).strip()
    body = f"# {name}\n"
    if description.strip():
        body += f"\n{description.strip()}\n"
    return f"---\n{frontmatter}\n---\n\n{body}"


def _parse_campaign_markdown(raw: str, fallback_slug: str) -> CampaignDetail:
    meta: dict[str, object] = {}
    body = raw
    if raw.startswith("---\n"):
        parts = raw.split("---", 2)
        if len(parts) == 3:
            loaded = yaml.safe_load(parts[1])
            if isinstance(loaded, dict):
                meta = loaded
            body = parts[2].lstrip("\n")

    slug = str(meta.get("slug") or fallback_slug)
    name = str(meta.get("name") or slug)
    system_profile = str(meta.get("system_profile") or DEFAULT_SYSTEM_PROFILE)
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
        created_at=created_at,
        markdown=body,
    )


class CampaignStore:
    def __init__(self, workspace_dir: Path) -> None:
        self._workspace_dir = workspace_dir

    def create(self, payload: CampaignCreate) -> CampaignDetail:
        cleaned_name = payload.name.strip()
        if not cleaned_name:
            raise ValueError("Campaign name cannot be blank.")
        slug = slugify(cleaned_name)
        self._workspace_dir.mkdir(parents=True, exist_ok=True)
        campaign_dir = self._workspace_dir / slug
        if campaign_dir.exists():
            raise CampaignAlreadyExistsError(f"Campaign '{slug}' already exists.")

        created_at = datetime.now(timezone.utc).isoformat()
        campaign_dir.mkdir(parents=True, exist_ok=False)
        for subdir in CAMPAIGN_SUBDIRS:
            (campaign_dir / subdir).mkdir(exist_ok=True)

        content = _render_campaign_markdown(
            name=cleaned_name,
            slug=slug,
            description=payload.description,
            system_profile=DEFAULT_SYSTEM_PROFILE,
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

    def get(self, slug: str) -> CampaignDetail:
        campaign_md = self._resolve_campaign_md(slug)
        return _parse_campaign_markdown(
            campaign_md.read_text(encoding="utf-8"),
            fallback_slug=slug,
        )

    def switch_system_profile(self, slug: str, system_profile: str) -> CampaignDetail:
        campaign_md = self._resolve_campaign_md(slug)
        raw = campaign_md.read_text(encoding="utf-8")
        meta: dict[str, object] = {}
        body = raw
        if raw.startswith("---\n"):
            parts = raw.split("---", 2)
            if len(parts) == 3:
                loaded = yaml.safe_load(parts[1])
                if isinstance(loaded, dict):
                    meta = loaded
                body = parts[2].lstrip("\n")

        meta["system_profile"] = system_profile
        frontmatter = yaml.safe_dump(meta, sort_keys=False).strip()
        updated_raw = f"---\n{frontmatter}\n---\n\n{body}"
        campaign_md.write_text(updated_raw, encoding="utf-8")
        return _parse_campaign_markdown(updated_raw, fallback_slug=slug)
