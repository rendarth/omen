"""DM-facing synthesis prompts. Not gated: the DM may see everything, including DM-only notes.

Sourcebook chunks and the Adventure Rail are ``dm-only`` context: they belong to the DM's
notebook and must never reach an NPC-facing prompt (US 20 / ADR-0002).
"""

from __future__ import annotations

from typing import TYPE_CHECKING

from omen.llm import LLMMessage
from omen.models import (
    CampaignDetail,
    PlotThreadDetail,
    PlotThreadSummary,
    SessionDetail,
    SynthesisAgent,
    SystemProfile,
)

if TYPE_CHECKING:
    from omen.adventure_rail import AdventureRailDetail


def _format_system_prompt(
    *,
    campaign: CampaignDetail,
    profile: SystemProfile,
    guidance: str,
    agent: SynthesisAgent | None = None,
    effective_tone: str | None = None,
) -> str:
    tone = effective_tone or profile.tone
    parts = [
        f"You are an editorial tabletop RPG assistant for the DM of '{campaign.name}'.",
        f"System Profile: {profile.name} (Tone: {tone}).",
    ]
    if agent is not None:
        parts.append(f"Synthesis Agent: {agent.name}. {agent.prompt_style}")
    parts.append(guidance)
    return " ".join(parts)


def build_session_synthesis_messages(
    *,
    campaign: CampaignDetail,
    profile: SystemProfile,
    session: SessionDetail,
    target: str,
    instructions: str = "",
    agent: SynthesisAgent | None = None,
    effective_tone: str | None = None,
    sourcebook_chunks: list[dict[str, object]] | None = None,
    adventure_rail: AdventureRailDetail | None = None,
    tangent_mode: str | None = None,
) -> list[LLMMessage]:
    """Assemble DM-facing synthesis prompt for Session prep or recap."""
    system_prompt = _format_system_prompt(
        campaign=campaign,
        profile=profile,
        guidance="Write clear, structured Markdown prose ready to paste into the DM's notebook.",
        agent=agent,
        effective_tone=effective_tone,
    )
    user_parts = [
        f"Synthesize the '{target}' section for Session '{session.title}'.",
        f"Campaign Description: {campaign.description}",
        f"Current Prep:\n{session.prep or '(none)'}",
        f"Play Log:\n{session.play_log or '(none)'}",
        f"Current Recap:\n{session.recap or '(none)'}",
        f"DM-Only Notes:\n{session.dm_only_notes or '(none)'}",
    ]
    _append_synthesis_context(
        user_parts, sourcebook_chunks, adventure_rail, instructions, tangent_mode=tangent_mode
    )
    return [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": "\n\n".join(user_parts)},
    ]


def format_chunks_context(chunks: list[dict[str, object]]) -> str:
    """Render Sourcebook chunks as the shared ``dm-only`` prompt context block.

    The one formatter for every DM-facing prompt that embeds chunks (Session
    synthesis, Next-Session Generation, and Adventure Rail extraction), so the
    chunk wire shape (``filename``/``page``/``chunk_index``/``content``) is
    serialized identically everywhere.
    """
    if not chunks:
        return "(no attached sourcebook chunks)"
    blocks: list[str] = []
    for chunk in chunks:
        location = (
            f"{chunk.get('filename', 'source')}"
            + (f" p. {chunk.get('page')}" if chunk.get("page") is not None else "")
            + f" (chunk {chunk.get('chunk_index')})"
        )
        blocks.append(f"### Source: {location}\n{chunk.get('content', '')}")
    return "Attached Sourcebook Context:\n" + "\n\n".join(blocks)


def _format_rail_context(rail: AdventureRailDetail) -> str:
    beats = (
        "\n".join(
            f"- {beat.title} [{beat.status}]"
            + (f" — {beat.section_reference}" if beat.section_reference else "")
            for beat in rail.beats
        )
        or "(no beats)"
    )
    refs = ", ".join(rail.section_references) or "(none)"
    return (
        f"Adventure Rail: {rail.title} (state: {rail.rail_state})\n"
        f"Section references: {refs}\n"
        f"Beats:\n{beats}"
    )


def _append_tangent_guidance(
    user_parts: list[str],
    adventure_rail: AdventureRailDetail | None,
    tangent_mode: str | None,
) -> None:
    is_tangent = tangent_mode == "confirm_tangent" or (
        adventure_rail is not None
        and adventure_rail.rail_state == "tangent"
        and tangent_mode != "override_on_rail"
    )
    if is_tangent:
        paused_beats = ""
        if adventure_rail is not None and adventure_rail.pre_tangent_snapshot is not None:
            paused = ", ".join(b.title for b in adventure_rail.pre_tangent_snapshot.beats)
            if paused:
                paused_beats = f" Paused main-plot beats: {paused}."
        user_parts.append(
            "DM Decision: Tangent confirmed. Follow the party's off-script direction while "
            "keeping the saved Adventure Rail intact. Include a dedicated '## Tie-Back Hooks' "
            "section with 1-3 optional, non-railroading Tie-Back Hooks that gently connect back "
            "to the saved Adventure Rail without forcing the players, AND a dedicated "
            "'## Tangent Prep' section with concrete forward-looking scenes, NPCs, locations, "
            "and complications so the DM is ready if players ignore the hooks and continue "
            "off-script." + paused_beats
        )
    elif tangent_mode == "override_on_rail":
        user_parts.append(
            "DM Decision: Stay on-rail. Ground the next session in the active Adventure Rail beats."
        )


def _append_synthesis_context(
    user_parts: list[str],
    sourcebook_chunks: list[dict[str, object]] | None,
    adventure_rail: AdventureRailDetail | None,
    instructions: str,
    tangent_mode: str | None = None,
) -> None:
    """Append sourcebook, Adventure Rail, and steering-instruction context to the prompt parts."""
    if sourcebook_chunks:
        user_parts.append(format_chunks_context(sourcebook_chunks))
    if adventure_rail is not None:
        user_parts.append(_format_rail_context(adventure_rail))
        user_parts.append(
            "Off-Script Check: Compare the session's play log and recap against the active "
            "Adventure Rail beats and note if the party has gone off-script."
        )
    _append_tangent_guidance(user_parts, adventure_rail, tangent_mode)
    if instructions.strip():
        user_parts.append(f"Additional DM Instructions:\n{instructions.strip()}")


def build_next_session_messages(
    *,
    campaign: CampaignDetail,
    profile: SystemProfile,
    previous: SessionDetail,
    threads: list[PlotThreadSummary],
    instructions: str = "",
    agent: SynthesisAgent | None = None,
    effective_tone: str | None = None,
    sourcebook_chunks: list[dict[str, object]] | None = None,
    adventure_rail: AdventureRailDetail | None = None,
    tangent_mode: str | None = None,
) -> list[LLMMessage]:
    """Build a DM-facing prompt to draft the next Session's Prep section.

    Pulls context from the previous Session's recap/play log plus the active
    Plot Threads, so the generated Prep continues the story where it left off.
    """
    thread_lines = (
        "\n".join(f"- {t.title} (status: {t.status})" for t in threads if t.status == "active")
        or "(none)"
    )
    system_prompt = _format_system_prompt(
        campaign=campaign,
        profile=profile,
        guidance=(
            "Draft the Prep section for the next Session: clear, structured Markdown "
            "ready to paste into the DM's notebook."
        ),
        agent=agent,
        effective_tone=effective_tone,
    )
    user_parts = [
        f"Draft the 'prep' section for the next Session in '{campaign.name}', continuing from Session '{previous.title}'.",
        f"Previous Session Recap:\n{previous.recap or '(none)'}",
        f"Previous Session Play Log:\n{previous.play_log or '(none)'}",
        f"Active Plot Threads:\n{thread_lines}",
    ]
    _append_synthesis_context(
        user_parts, sourcebook_chunks, adventure_rail, instructions, tangent_mode=tangent_mode
    )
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
    agent: SynthesisAgent | None = None,
    effective_tone: str | None = None,
) -> list[LLMMessage]:
    """Assemble DM-facing synthesis prompt for a Plot Thread."""
    system_prompt = _format_system_prompt(
        campaign=campaign,
        profile=profile,
        guidance="Write concise, evocative Markdown prose for the DM's campaign notebook.",
        agent=agent,
        effective_tone=effective_tone,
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
