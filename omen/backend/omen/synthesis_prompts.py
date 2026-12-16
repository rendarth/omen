"""DM-facing synthesis prompts. Not gated: the DM may see everything, including DM-only notes."""

from omen.llm import LLMMessage
from omen.models import CampaignDetail, PlotThreadDetail, SessionDetail, SystemProfile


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
