import re

from omen.llm import LLMMessage
from omen.models import (
    CampaignDetail,
    NPCDetail,
    PlotThreadDetail,
    SessionDetail,
    SystemProfile,
)

_FRONTMATTER_RE = re.compile(r"\A---\s*\n.*?\n---\s*\n?", re.DOTALL)
_DM_COMMENT_BLOCK_RE = re.compile(
    r"<!--\s*dm-only\s*-->.*?<!--\s*/dm-only\s*-->",
    re.DOTALL | re.IGNORECASE,
)
_DM_FENCE_BLOCK_RE = re.compile(
    r":::\s*dm-only\b.*?:::",
    re.DOTALL | re.IGNORECASE,
)
_NPC_COMMENT_BLOCK_RE = re.compile(
    r"<!--\s*npc:([a-zA-Z0-9_-]+)\s*-->(.*?)<!--\s*/npc:\1\s*-->",
    re.DOTALL | re.IGNORECASE,
)
_HEADING_RE = re.compile(r"^(#{1,6})\s+(.*)$")
_DM_HEADING_RE = re.compile(r"\bdm[\s-]*only\b", re.IGNORECASE)


def is_visible_to_npc(visibility: str, speaking_npc_slug: str) -> bool:
    normalized = visibility.strip().lower()
    if normalized == "dm-only":
        return False
    if normalized.startswith("npc:"):
        return normalized[4:].strip() == speaking_npc_slug.strip().lower()
    return True


def strip_restricted_markdown(
    text: str,
    speaking_npc_slug: str | None = None,
) -> str:
    """Deterministically strip frontmatter, dm-only sections/blocks, and foreign npc:<id> blocks."""
    cleaned = _FRONTMATTER_RE.sub("", text)
    cleaned = _DM_COMMENT_BLOCK_RE.sub("", cleaned)
    cleaned = _DM_FENCE_BLOCK_RE.sub("", cleaned)

    target_slug = speaking_npc_slug.strip().lower() if speaking_npc_slug else None

    def _replace_npc_block(match: re.Match[str]) -> str:
        scoped_id = match.group(1).strip().lower()
        if target_slug is not None and scoped_id == target_slug:
            return match.group(2).strip()
        return ""

    cleaned = _NPC_COMMENT_BLOCK_RE.sub(_replace_npc_block, cleaned)

    output_lines: list[str] = []
    skip_until_level: int | None = None
    for line in cleaned.splitlines():
        heading_match = _HEADING_RE.match(line)
        if heading_match:
            level = len(heading_match.group(1))
            heading_text = heading_match.group(2)
            if skip_until_level is not None and level <= skip_until_level:
                skip_until_level = None
            if _DM_HEADING_RE.search(heading_text):
                skip_until_level = level
                continue
        if skip_until_level is None:
            output_lines.append(line)

    return "\n".join(output_lines).strip()


def build_npc_dialogue_messages(
    *,
    campaign: CampaignDetail,
    profile: SystemProfile,
    speaking_npc: NPCDetail,
    sessions: list[SessionDetail],
    plot_threads: list[PlotThreadDetail],
    other_npcs: list[NPCDetail],
    prompt: str,
    history: list[dict[str, str]] | None = None,
) -> list[LLMMessage]:
    """Assemble Spoiler-Gate-filtered prompt messages for live NPC dialogue."""
    npc_slug = speaking_npc.slug
    context_parts: list[str] = [
        f"You are roleplaying as {speaking_npc.name} in the tabletop RPG campaign '{campaign.name}'.",
        f"System Profile: {profile.name} (Tone: {profile.tone}).",
        "Stay in character, speak concisely, and only reference facts in the context below.",
    ]

    if campaign.description.strip():
        context_parts.append(
            f"Campaign Overview:\n{strip_restricted_markdown(campaign.description, npc_slug)}"
        )

    safe_campaign_md = strip_restricted_markdown(campaign.markdown, npc_slug)
    if safe_campaign_md:
        context_parts.append(f"Campaign Notes:\n{safe_campaign_md}")

    npc_lines = [f"Name: {speaking_npc.name}"]
    if speaking_npc.role.strip():
        npc_lines.append(f"Role: {speaking_npc.role.strip()}")
    if speaking_npc.relationships:
        npc_lines.append(f"Relationships: {', '.join(speaking_npc.relationships)}")
    safe_public_knowledge = strip_restricted_markdown(
        speaking_npc.public_knowledge, npc_slug
    )
    if safe_public_knowledge:
        npc_lines.append(f"What you know:\n{safe_public_knowledge}")
    context_parts.append("Your Character Profile:\n" + "\n".join(npc_lines))

    visible_npcs = [
        npc
        for npc in other_npcs
        if npc.slug != npc_slug and is_visible_to_npc(npc.visibility, npc_slug)
    ]
    if visible_npcs:
        other_lines = [
            f"- {npc.name} ({npc.role or 'NPC'}): {strip_restricted_markdown(npc.public_knowledge, npc_slug)}"
            for npc in visible_npcs
        ]
        context_parts.append("Other Known Figures:\n" + "\n".join(other_lines))

    visible_sessions = [
        s for s in sessions if is_visible_to_npc(s.visibility, npc_slug)
    ]
    if visible_sessions:
        session_lines: list[str] = []
        for s in visible_sessions:
            recap = strip_restricted_markdown(s.recap, npc_slug)
            play_log = strip_restricted_markdown(s.play_log, npc_slug)
            summary = recap or play_log
            if summary:
                session_lines.append(f"- {s.title}: {summary}")
        if session_lines:
            context_parts.append("Recent Events:\n" + "\n".join(session_lines))

    visible_threads = [
        t for t in plot_threads if is_visible_to_npc(t.visibility, npc_slug)
    ]
    if visible_threads:
        thread_lines: list[str] = []
        for t in visible_threads:
            happened = strip_restricted_markdown(t.what_happened, npc_slug)
            tensions = strip_restricted_markdown(t.active_tensions, npc_slug)
            parts = [p for p in (happened, tensions) if p]
            if parts:
                thread_lines.append(f"- {t.title} ({t.status}): {' | '.join(parts)}")
        if thread_lines:
            context_parts.append("Active Rumors & Plot Threads:\n" + "\n".join(thread_lines))

    messages: list[LLMMessage] = [
        {"role": "system", "content": "\n\n".join(context_parts)}
    ]
    for turn in history or []:
        role = turn.get("role", "")
        content = turn.get("content", "").strip()
        if role in {"user", "assistant"} and content:
            messages.append(
                {
                    "role": "user" if role == "user" else "assistant",
                    "content": content,
                }
            )
    messages.append({"role": "user", "content": prompt.strip()})
    return messages


def build_session_synthesis_messages(
    *,
    campaign: CampaignDetail,
    profile: SystemProfile,
    session: SessionDetail,
    target: str,
    instructions: str = "",
) -> list[LLMMessage]:
    """Assemble DM-facing synthesis prompt for Session prep or recap."""
    system_prompt = (
        f"You are an editorial tabletop RPG assistant for the DM of '{campaign.name}'. "
        f"System Profile: {profile.name} (Tone: {profile.tone}). "
        "Write clear, structured Markdown prose ready to paste into the DM's notebook."
    )
    user_parts = [
        f"Synthesize the '{target}' section for Session '{session.title}'.",
        f"Campaign Description: {campaign.description}",
        f"Current Prep:\n{session.prep or '(none)'}",
        f"Play Log:\n{session.play_log or '(none)'}",
        f"Current Recap:\n{session.recap or '(none)'}",
        f"DM-Only Notes:\n{session.dm_only_notes or '(none)'}",
    ]
    if instructions.strip():
        user_parts.append(f"Additional DM Instructions:\n{instructions.strip()}")
    return [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": "\n\n".join(user_parts)},
    ]


def build_plot_thread_synthesis_messages(
    *,
    campaign: CampaignDetail,
    profile: SystemProfile,
    thread: PlotThreadDetail,
    target: str,
    instructions: str = "",
) -> list[LLMMessage]:
    """Assemble DM-facing synthesis prompt for a Plot Thread."""
    system_prompt = (
        f"You are an editorial tabletop RPG assistant for the DM of '{campaign.name}'. "
        f"System Profile: {profile.name} (Tone: {profile.tone}). "
        "Write concise, evocative Markdown prose for the DM's campaign notebook."
    )
    user_parts = [
        f"Synthesize '{target}' for Plot Thread '{thread.title}' (status: {thread.status}).",
        f"What Happened:\n{thread.what_happened or '(none)'}",
        f"Active Tensions:\n{thread.active_tensions or '(none)'}",
        f"What Might Happen:\n{thread.what_might_happen or '(none)'}",
        f"DM-Only Notes:\n{thread.dm_only_notes or '(none)'}",
    ]
    if instructions.strip():
        user_parts.append(f"Additional DM Instructions:\n{instructions.strip()}")
    return [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": "\n\n".join(user_parts)},
    ]
