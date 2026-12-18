"""What an NPC may know, and the prompt built from it (ADR-0002).

``NPC_VISIBLE_FIELDS`` is an allow-list per entity kind: a field not listed here never
reaches the LLM. A new field on an entity model stays hidden until someone adds it here.
"""

from typing import Literal

from pydantic import BaseModel

from omen.llm import LLMMessage
from omen.models import (
    CampaignDetail,
    NPCDetail,
    PlotThreadDetail,
    QuestDetail,
    SessionDetail,
    SystemProfile,
)
from omen.spoiler_gate import PUBLIC, is_visible_to_npc, strip_restricted_markdown

EntityKind = Literal["campaign", "npc", "session", "plot_thread", "quest"]
NPCView = dict[str, str | list[str]]


class SpoilerGateError(Exception):
    """Raised when the Spoiler Gate blocks an operation."""


NPC_VISIBLE_FIELDS: dict[EntityKind, tuple[str, ...]] = {
    "campaign": ("name", "description", "markdown"),
    "npc": ("name", "role", "relationships", "public_knowledge", "roleplay_posture"),
    "session": ("title", "recap", "play_log"),
    "plot_thread": ("title", "status", "what_happened", "active_tensions"),
    "quest": ("title", "status", "objective", "quest_giver", "stakes_rewards"),
}


def npc_view(kind: EntityKind, entity: BaseModel, speaking_npc_slug: str) -> NPCView | None:
    """Project ``entity`` onto the fields the speaking NPC may see.

    Returns ``None`` when the entity's visibility tag hides it from this NPC. Text
    fields are stripped of DM-only and foreign NPC-scoped content.
    """
    if not is_visible_to_npc(getattr(entity, "visibility", PUBLIC), speaking_npc_slug):
        return None
    view: NPCView = {}
    for field in NPC_VISIBLE_FIELDS[kind]:
        value = getattr(entity, field)
        if isinstance(value, list):
            view[field] = [
                s for s in (strip_restricted_markdown(v, speaking_npc_slug) for v in value) if s
            ]
        else:
            view[field] = strip_restricted_markdown(str(value), speaking_npc_slug)
    return view


def _text(view: NPCView, field: str) -> str:
    value = view[field]
    assert isinstance(value, str)  # noqa: S101 - allow-list fields are declared per kind
    return value


def _items(view: NPCView, field: str) -> list[str]:
    value = view[field]
    assert isinstance(value, list)  # noqa: S101 - allow-list fields are declared per kind
    return value


def build_npc_dialogue_messages(
    *,
    campaign: CampaignDetail,
    profile: SystemProfile,
    speaking_npc: NPCDetail,
    sessions: list[SessionDetail],
    plot_threads: list[PlotThreadDetail],
    other_npcs: list[NPCDetail],
    prompt: str,
    quests: list[QuestDetail] | None = None,
    history: list[dict[str, str]] | None = None,
) -> list[LLMMessage]:
    """Assemble Spoiler-Gate-filtered prompt messages for live NPC dialogue."""
    npc_slug = speaking_npc.slug
    campaign_view = npc_view("campaign", campaign, npc_slug)
    self_view = npc_view("npc", speaking_npc, npc_slug)
    if self_view is None:
        raise SpoilerGateError(
            f"NPC '{speaking_npc.slug}' is hidden by the Spoiler Gate "
            f"(visibility '{speaking_npc.visibility}') and cannot speak in live dialogue "
            f"until its visibility is 'public' or 'npc:{speaking_npc.slug}'."
        )
    if campaign_view is None:
        raise SpoilerGateError(
            f"Campaign '{campaign.slug}' is hidden by the Spoiler Gate from NPC '{npc_slug}'."
        )

    context_parts: list[str] = [
        f"You are roleplaying as {_text(self_view, 'name')} in the tabletop RPG campaign "
        f"'{_text(campaign_view, 'name')}'.",
        f"System Profile: {profile.name} (Tone: {profile.tone}).",
        "Stay in character, speak concisely, and only reference facts in the context below.",
    ]

    if _text(campaign_view, "description"):
        context_parts.append(f"Campaign Overview:\n{_text(campaign_view, 'description')}")
    if _text(campaign_view, "markdown"):
        context_parts.append(f"Campaign Notes:\n{_text(campaign_view, 'markdown')}")

    npc_lines = [f"Name: {_text(self_view, 'name')}"]
    if _text(self_view, "role"):
        npc_lines.append(f"Role: {_text(self_view, 'role')}")
    if _items(self_view, "relationships"):
        npc_lines.append(f"Relationships: {', '.join(_items(self_view, 'relationships'))}")
    if _text(self_view, "public_knowledge"):
        npc_lines.append(f"What you know:\n{_text(self_view, 'public_knowledge')}")
    posture = _text(self_view, "roleplay_posture")
    if posture:
        npc_lines.append(f"Roleplay Posture:\n{posture}")
    context_parts.append("Your Character Profile:\n" + "\n".join(npc_lines))

    other_views = [
        v
        for npc in other_npcs
        if npc.slug != npc_slug and (v := npc_view("npc", npc, npc_slug)) is not None
    ]
    if other_views:
        other_lines = [
            f"- {_text(v, 'name')} ({_text(v, 'role') or 'NPC'}): {_text(v, 'public_knowledge')}"
            for v in other_views
        ]
        context_parts.append("Other Known Figures:\n" + "\n".join(other_lines))

    session_lines: list[str] = []
    for session in sessions:
        sv = npc_view("session", session, npc_slug)
        if sv is None:
            continue
        summary = _text(sv, "recap") or _text(sv, "play_log")
        if summary:
            session_lines.append(f"- {_text(sv, 'title')}: {summary}")
    if session_lines:
        context_parts.append("Recent Events:\n" + "\n".join(session_lines))

    thread_lines: list[str] = []
    for thread in plot_threads:
        tv = npc_view("plot_thread", thread, npc_slug)
        if tv is None:
            continue
        parts = [p for p in (_text(tv, "what_happened"), _text(tv, "active_tensions")) if p]
        if parts:
            thread_lines.append(
                f"- {_text(tv, 'title')} ({_text(tv, 'status')}): {' | '.join(parts)}"
            )
    if thread_lines:
        context_parts.append("Active Rumors & Plot Threads:\n" + "\n".join(thread_lines))

    quest_lines: list[str] = []
    for quest in quests or []:
        qv = npc_view("quest", quest, npc_slug)
        if qv is None:
            continue
        q_parts = [
            p
            for p in (
                _text(qv, "objective"),
                f"Quest Giver: {_text(qv, 'quest_giver')}" if _text(qv, "quest_giver") else "",
                f"Stakes/Rewards: {_text(qv, 'stakes_rewards')}"
                if _text(qv, "stakes_rewards")
                else "",
            )
            if p
        ]
        if q_parts:
            quest_lines.append(
                f"- {_text(qv, 'title')} ({_text(qv, 'status')}): {' | '.join(q_parts)}"
            )
    if quest_lines:
        context_parts.append("Active Quests:\n" + "\n".join(quest_lines))

    messages: list[LLMMessage] = [{"role": "system", "content": "\n\n".join(context_parts)}]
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
