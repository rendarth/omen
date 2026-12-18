"""DM-facing synthesis prompts. Not gated: the DM may see everything, including DM-only notes."""

from omen.llm import LLMMessage
from omen.models import (
    CampaignDetail,
    PlotThreadDetail,
    PlotThreadSummary,
    SessionDetail,
    SynthesisAgent,
    SystemProfile,
)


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
    if instructions.strip():
        user_parts.append(f"Additional DM Instructions:\n{instructions.strip()}")
    return [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": "\n\n".join(user_parts)},
    ]


def build_next_session_messages(
    *,
    campaign: CampaignDetail,
    profile: SystemProfile,
    previous: SessionDetail,
    threads: list[PlotThreadSummary],
    instructions: str = "",
    agent: SynthesisAgent | None = None,
    effective_tone: str | None = None,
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
