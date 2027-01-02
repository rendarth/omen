from collections.abc import Mapping
from typing import Literal

from omen.models import SynthesisAgent, SynthesisRole, SystemProfile, ToneConfig
from omen.system_profile_mechanics import BUILTIN_PROFILE_MECHANICS, ProfileMechanics

BASE_DARK_THEME: dict[str, str] = {
    "--bg-canvas": "#16181f",
    "--bg-surface": "#1d2029",
    "--bg-elevated": "#252936",
    "--border-subtle": "rgba(255, 255, 255, 0.12)",
    "--border-strong": "rgba(255, 255, 255, 0.22)",
    "--text-primary": "#f5f6f8",
    "--text-secondary": "#cccccc",
    "--text-muted": "#8a8f9e",
    "--accent-primary": "#8a6c3c",
    "--accent-hover": "#a6844d",
    "--accent-subtle": "rgba(138, 108, 60, 0.16)",
    "--danger": "#c45c5c",
    "--danger-subtle": "rgba(196, 92, 92, 0.10)",
    "--bg-scrim": "rgba(0, 0, 0, 0.72)",
    "--spoiler-dm-bg": "rgba(196, 92, 92, 0.08)",
    "--spoiler-dm-border": "#b85454",
    "--spoiler-npc-bg": "rgba(116, 158, 132, 0.08)",
    "--spoiler-npc-border": "#6b947b",
    "--chrome-bg": "#1e2231",
    "--chrome-surface": "#222639",
    "--chrome-border": "rgba(255, 255, 255, 0.12)",
    "--chrome-radius": "16px",
    "--chrome-gap": "8px",
    "--chrome-shadow": (
        "0 3px 5px -1px rgba(0, 0, 0, 0.2), "
        "0 5px 8px 0 rgba(0, 0, 0, 0.14), "
        "0 1px 14px 0 rgba(0, 0, 0, 0.12)"
    ),
    "--chrome-shadow-sm": (
        "0 2px 1px -1px rgba(0, 0, 0, 0.2), "
        "0 1px 1px 0 rgba(0, 0, 0, 0.14), "
        "0 1px 3px 0 rgba(0, 0, 0, 0.12)"
    ),
    "--sheet-pad": "12px",
    "--sheet-gap": "8px",
    "--stat-row-gap": "4px",
    "--radius-stat": "3px",
    "--leading-stat": "1.25",
    "--leading-sheet-heading": "1.3",
    "--stat-rule": "#5b160c",
    "--stat-accent": "#c53131",
    "--radius-sm": "4px",
    "--radius-md": "8px",
    "--radius-pill": "9999px",
    "--shadow-elevated": "0 4px 16px rgba(0, 0, 0, 0.5)",
    "--font-display": '"Newsreader", Georgia, serif',
    "--font-body": '"Instrument Sans", system-ui, sans-serif',
    "--font-mono": '"JetBrains Mono", ui-monospace, monospace',
}


class SystemProfileNotFoundError(Exception):
    pass


class SynthesisAgentNotFoundError(Exception):
    pass


CANONICAL_TERMINOLOGY: dict[str, str] = {
    "dm": "Dungeon Master",
    "campaign": "Campaign",
    "npc": "NPC",
    "npcs": "NPCs",
    "session": "Session",
    "sessions": "Sessions",
    "plot_thread": "Plot Thread",
    "plot_threads": "Plot Threads",
    "rulebooks": "Rulebooks",
}


def resolve_theme(overrides: dict[str, str]) -> dict[str, str]:
    return {**BASE_DARK_THEME, **overrides}


def _build_profile(
    *,
    id: str,
    name: str,
    description: str,
    tone: str,
    terminology: dict[str, str],
    templates: dict[str, str],
    theme_overrides: dict[str, str],
    synthesis_agents: list[SynthesisAgent],
    default_synthesis_agents: dict[SynthesisRole, str],
    polarity: Literal["dark", "light"] = "dark",
) -> SystemProfile:
    mechanics = BUILTIN_PROFILE_MECHANICS.get(id, ProfileMechanics())
    return SystemProfile(
        id=id,
        name=name,
        description=description,
        tone=tone,
        terminology=terminology,
        templates=templates,
        theme_overrides=theme_overrides,
        resolved_theme=resolve_theme(theme_overrides),
        polarity=polarity,
        stat_schema=mechanics.stat_schema,
        roll_tables=mechanics.roll_tables,
        social_difficulty=mechanics.social_difficulty,
        encounter_balance=mechanics.encounter_balance,
        starter_bestiary=mechanics.starter_bestiary,
        synthesis_agents=synthesis_agents,
        default_synthesis_agents=default_synthesis_agents,
    )


_BUILTIN_PROFILES: list[SystemProfile] = [
    _build_profile(
        id="generic",
        name="Generic (Default)",
        description="Ruleset-agnostic dark-mode-first workspace for any tabletop RPG.",
        tone="Neutral, adaptable, and grounded.",
        terminology=dict(CANONICAL_TERMINOLOGY),
        templates={
            "session": "# Session\n\n## Prep\n\n## Play Log\n\n## Recap\n",
            "npc": "# NPC\n\n## Voice\n\n## Public Knowledge\n\n## DM-Only Notes\n",
            "plot_thread": "# Plot Thread\n\n## What Happened\n\n## Active Tensions\n\n## What Might Happen\n",
        },
        theme_overrides={},
        synthesis_agents=[
            SynthesisAgent(
                id="chronicler",
                name="Chronicler",
                description="Clear, structured session prep and recap editor.",
                prompt_style=(
                    "Write crisp, practical tabletop RPG notes with scannable headings, "
                    "concrete hooks, and actionable DM reminders."
                ),
            ),
            SynthesisAgent(
                id="cartographer",
                name="Cartographer",
                description="Sparks grounded opening hooks and campaign situations.",
                prompt_style=(
                    "Frame compelling opening situations with clear stakes, immediate "
                    "choices for the party, and intriguing local details."
                ),
            ),
            SynthesisAgent(
                id="story-architect",
                name="Story Architect",
                description="Weaves quests and ongoing plot threads from campaign events.",
                prompt_style=(
                    "Connect past events, active factions, and unresolved tensions into "
                    "cohesive, playable quests and plot threads."
                ),
            ),
        ],
        default_synthesis_agents={
            "session_synthesis": "chronicler",
            "hook_synthesis": "cartographer",
            "quest_thread_builder": "story-architect",
        },
    ),
    _build_profile(
        id="dnd5e",
        name="D&D 5e",
        description="High-adventure fantasy with warm gilded parchment accents and heroic framing.",
        tone="Heroic, evocative, and mythic high fantasy.",
        terminology={
            "dm": "Dungeon Master",
            "campaign": "Campaign",
            "npc": "Non-Player Character",
            "npcs": "NPCs",
            "session": "Session",
            "sessions": "Sessions",
            "plot_thread": "Quest Thread",
            "plot_threads": "Quests & Threads",
            "rulebooks": "Sourcebooks",
        },
        templates={
            "session": "# Session\n\n## Adventure Hooks\n\n## Encounters\n\n## Chronicle\n",
            "npc": "# NPC\n\n## Ancestry & Role\n\n## Mannerisms & Voice\n\n## Secrets (dm-only)\n",
            "plot_thread": "# Quest Thread\n\n## Current Rumors\n\n## Factions Involved\n\n## Escalation\n",
        },
        theme_overrides={
            "--bg-canvas": "#130f0e",
            "--bg-surface": "#1b1514",
            "--bg-elevated": "#251d1b",
            "--border-subtle": "#332724",
            "--border-strong": "#4d3a35",
            "--text-primary": "#f2eadc",
            "--text-secondary": "#b8a99a",
            "--text-muted": "#827366",
            "--accent-primary": "#c9973e",
            "--accent-hover": "#dfb057",
            "--accent-subtle": "rgba(201, 151, 62, 0.13)",
            "--danger": "#b84242",
            "--danger-subtle": "rgba(184, 66, 66, 0.12)",
            "--spoiler-dm-bg": "rgba(168, 56, 56, 0.10)",
            "--spoiler-dm-border": "#a83838",
            "--spoiler-npc-bg": "rgba(201, 151, 62, 0.08)",
            "--spoiler-npc-border": "#c9973e",
            "--radius-sm": "3px",
            "--radius-md": "4px",
        },
        synthesis_agents=[
            SynthesisAgent(
                id="lorekeeper",
                name="Lorekeeper",
                description="High-fantasy chronicler for D&D 5e session prep and recaps.",
                prompt_style=(
                    "Adopt the voice of an evocative high-fantasy lorekeeper: weave heroic "
                    "beats, memorable NPCs, and clear encounter setups for D&D 5e."
                ),
            ),
            SynthesisAgent(
                id="tavern-bard",
                name="Tavern Bard",
                description="Spins enticing adventure hooks and rumors for Session 0.",
                prompt_style=(
                    "Craft vivid, enticing adventure hooks like a seasoned tavern bard—rich "
                    "with local rumors, rival patrons, and immediate calls to adventure."
                ),
            ),
            SynthesisAgent(
                id="guildmaster",
                name="Guildmaster",
                description="Drafts structured quests, bounties, and faction threads.",
                prompt_style=(
                    "Draft quests and faction threads with clear objectives, patrons, "
                    "escalating stakes, and tangible rewards suited to a 5e adventuring party."
                ),
            ),
        ],
        default_synthesis_agents={
            "session_synthesis": "lorekeeper",
            "hook_synthesis": "tavern-bard",
            "quest_thread_builder": "guildmaster",
        },
    ),
    _build_profile(
        id="mork-borg",
        name="Mörk Borg",
        description="Doom-metal OSR apocalypse in pitch black and acid yellow.",
        tone="Bleak, doomed, grotesque, and darkly poetic.",
        terminology={
            "dm": "Game Master",
            "campaign": "Doomed World",
            "npc": "Wretch",
            "npcs": "Wretches",
            "session": "Doom",
            "sessions": "Miseries",
            "plot_thread": "Misery",
            "plot_threads": "Omens & Doom",
            "rulebooks": "Scrolls",
        },
        templates={
            "session": "# Doom\n\n## Active Miseries\n\n## Omens & Encounters\n\n## Aftermath\n",
            "npc": "# Wretch\n\n## Appearance & Voice\n\n## Desperation\n\n## Hidden Rot (dm-only)\n",
            "plot_thread": "# Misery\n\n## Signs of the End\n\n## Who Suffers\n\n## Worse Yet\n",
        },
        theme_overrides={
            "--bg-canvas": "#070707",
            "--bg-surface": "#101010",
            "--bg-elevated": "#181818",
            "--border-subtle": "#2e2e2e",
            "--border-strong": "#ffe800",
            "--text-primary": "#f5f2e8",
            "--text-secondary": "#bdb9ae",
            "--text-muted": "#7a776f",
            "--accent-primary": "#ffe800",
            "--accent-hover": "#fff04d",
            "--accent-subtle": "rgba(255, 232, 0, 0.12)",
            "--danger": "#ff3b5c",
            "--danger-subtle": "rgba(255, 59, 92, 0.12)",
            "--spoiler-dm-bg": "rgba(255, 59, 92, 0.10)",
            "--spoiler-dm-border": "#ff3b5c",
            "--spoiler-npc-bg": "rgba(255, 232, 0, 0.07)",
            "--spoiler-npc-border": "#ffe800",
            "--radius-sm": "0px",
            "--radius-md": "0px",
            "--font-display": '"Syne", sans-serif',
            "--font-body": '"JetBrains Mono", ui-monospace, monospace',
            "--font-mono": '"JetBrains Mono", ui-monospace, monospace',
        },
        synthesis_agents=[
            SynthesisAgent(
                id="herald-of-doom",
                name="Herald of Doom",
                description="Bleak, poetic chronicler of Miseries and doomed expeditions.",
                prompt_style=(
                    "Write in stark, doom-metal OSR prose—terse, grotesque, darkly poetic, "
                    "and heavy with dread for a dying world."
                ),
            ),
            SynthesisAgent(
                id="prophet-of-rot",
                name="Prophet of Rot",
                description="Conjures cursed omens and desperate opening hooks.",
                prompt_style=(
                    "Deliver ominous, fatalistic hooks steeped in rot, heresy, and "
                    "desperate survival; keep every line sharp and evocative."
                ),
            ),
            SynthesisAgent(
                id="carrion-scribe",
                name="Carrion Scribe",
                description="Records grim bargains, blighted quests, and escalating Miseries.",
                prompt_style=(
                    "Frame quests and Miseries as brutal bargains with terrible costs, "
                    "untrustworthy patrons, and inevitable fallout."
                ),
            ),
        ],
        default_synthesis_agents={
            "session_synthesis": "herald-of-doom",
            "hook_synthesis": "prophet-of-rot",
            "quest_thread_builder": "carrion-scribe",
        },
    ),
    _build_profile(
        id="cy-borg",
        name="Cy_Borg",
        description="Nano-infested cyberpunk dystopia in deep void black and neon cyan.",
        tone="Gritty, corporate-hostile, frantic, and chrome-scarred.",
        terminology={
            "dm": "Game Master",
            "campaign": "Grid",
            "npc": "Contact",
            "npcs": "Contacts",
            "session": "Run",
            "sessions": "Runs",
            "plot_thread": "Contract",
            "plot_threads": "Leads & Contracts",
            "rulebooks": "Databanks",
        },
        templates={
            "session": "# Run\n\n## Target & Payout\n\n## Security & Threats\n\n## Fallout\n",
            "npc": "# Contact\n\n## Handle & Voice\n\n## Allegiance\n\n## Burn Notice (dm-only)\n",
            "plot_thread": "# Contract\n\n## Feed Chatter\n\n## Corp Heat\n\n## Blowback\n",
        },
        theme_overrides={
            "--bg-canvas": "#06090e",
            "--bg-surface": "#0c121b",
            "--bg-elevated": "#131c29",
            "--border-subtle": "#1f2d40",
            "--border-strong": "#00e5ff",
            "--text-primary": "#e8f1f8",
            "--text-secondary": "#9fb3c8",
            "--text-muted": "#5c738a",
            "--accent-primary": "#00e5ff",
            "--accent-hover": "#5cefff",
            "--accent-subtle": "rgba(0, 229, 255, 0.12)",
            "--danger": "#ff2a85",
            "--danger-subtle": "rgba(255, 42, 133, 0.12)",
            "--spoiler-dm-bg": "rgba(255, 42, 133, 0.10)",
            "--spoiler-dm-border": "#ff2a85",
            "--spoiler-npc-bg": "rgba(0, 229, 255, 0.08)",
            "--spoiler-npc-border": "#00e5ff",
            "--radius-sm": "0px",
            "--radius-md": "0px",
            "--font-display": '"Syne", sans-serif',
            "--font-body": '"JetBrains Mono", ui-monospace, monospace',
            "--font-mono": '"JetBrains Mono", ui-monospace, monospace',
        },
        synthesis_agents=[
            SynthesisAgent(
                id="fixer-ai",
                name="Fixer AI",
                description="Terse, street-smart mission briefer for Cy_Borg runs.",
                prompt_style=(
                    "Write like a burnt-out cyberpunk fixer AI: clipped, neon-gritty, "
                    "paranoid about corp surveillance, and focused on payout and fallout."
                ),
            ),
            SynthesisAgent(
                id="net-broker",
                name="Net Broker",
                description="Feeds encrypted job leads and dirty opening hooks.",
                prompt_style=(
                    "Pitch high-risk street hooks like an underground net broker—short, "
                    "urgent, laced with corp double-crosses and nano-plague rumors."
                ),
            ),
            SynthesisAgent(
                id="deck-architect",
                name="Deck Architect",
                description="Maps contracts, corp heat, and cascading blowback.",
                prompt_style=(
                    "Structure contracts and leads around target assets, hostile factions, "
                    "escalating corp heat, and messy street-level blowback."
                ),
            ),
        ],
        default_synthesis_agents={
            "session_synthesis": "fixer-ai",
            "hook_synthesis": "net-broker",
            "quest_thread_builder": "deck-architect",
        },
    ),
]


class SystemProfileRegistry:
    def __init__(self, profiles: list[SystemProfile] | None = None) -> None:
        items = profiles if profiles is not None else _BUILTIN_PROFILES
        self._by_id: dict[str, SystemProfile] = {p.id: p for p in items}

    def list_all(self) -> list[SystemProfile]:
        return list(self._by_id.values())

    def get(self, profile_id: str) -> SystemProfile:
        profile = self._by_id.get(profile_id)
        if profile is None:
            raise SystemProfileNotFoundError(f"System Profile '{profile_id}' not found.")
        return profile


def resolve_synthesis_agent(
    profile: SystemProfile,
    role: SynthesisRole,
    *,
    agent_override: str | None = None,
    campaign_defaults: Mapping[SynthesisRole, str] | None = None,
) -> SynthesisAgent | None:
    """Resolve effective Synthesis Agent: per-run override -> campaign default -> profile default."""
    agents_by_id = {agent.id: agent for agent in profile.synthesis_agents}

    if agent_override is not None and agent_override.strip():
        agent = agents_by_id.get(agent_override)
        if agent is None:
            raise SynthesisAgentNotFoundError(
                f"Synthesis Agent '{agent_override}' not found in System Profile '{profile.id}'."
            )
        return agent

    if campaign_defaults:
        campaign_agent_id = campaign_defaults.get(role)
        if campaign_agent_id and campaign_agent_id in agents_by_id:
            return agents_by_id[campaign_agent_id]

    default_id = profile.default_synthesis_agents.get(role)
    if default_id:
        return agents_by_id.get(default_id)
    return None


def _has_tone_content(tone: ToneConfig | None) -> bool:
    if tone is None:
        return False
    return bool([t for t in tone.tags if t.strip()] or tone.vibe_note.strip())


def resolve_effective_tone(
    profile: SystemProfile,
    *,
    campaign_tone: ToneConfig | None = None,
    session_tone: ToneConfig | None = None,
) -> str:
    """Resolve effective tone: session override -> campaign default, layered on profile baseline."""
    overlay = (
        session_tone
        if _has_tone_content(session_tone)
        else (campaign_tone if _has_tone_content(campaign_tone) else None)
    )
    if overlay is None:
        return profile.tone

    parts: list[str] = []
    clean_tags = [t.strip() for t in overlay.tags if t.strip()]
    if clean_tags:
        parts.append(", ".join(clean_tags))
    if overlay.vibe_note.strip():
        parts.append(overlay.vibe_note.strip())
    return f"{profile.tone} | Table tone: {' — '.join(parts)}"
