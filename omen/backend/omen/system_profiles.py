from typing import Literal

from omen.models import SystemProfile
from omen.system_profile_mechanics import BUILTIN_PROFILE_MECHANICS, ProfileMechanics

BASE_DARK_THEME: dict[str, str] = {
    "--bg-canvas": "#111110",
    "--bg-surface": "#181816",
    "--bg-elevated": "#21201d",
    "--border-subtle": "#2b2925",
    "--border-strong": "#3f3c36",
    "--text-primary": "#ece7dc",
    "--text-secondary": "#b0a99c",
    "--text-muted": "#7a7469",
    "--accent-primary": "#c98a3a",
    "--accent-hover": "#dca052",
    "--accent-subtle": "rgba(201, 138, 58, 0.12)",
    "--danger": "#c45c5c",
    "--danger-subtle": "rgba(196, 92, 92, 0.10)",
    "--bg-scrim": "rgba(0, 0, 0, 0.72)",
    "--spoiler-dm-bg": "rgba(196, 92, 92, 0.08)",
    "--spoiler-dm-border": "#b85454",
    "--spoiler-npc-bg": "rgba(116, 158, 132, 0.08)",
    "--spoiler-npc-border": "#6b947b",
    "--radius-sm": "3px",
    "--radius-md": "4px",
    "--font-display": '"Newsreader", Georgia, serif',
    "--font-body": '"Instrument Sans", system-ui, sans-serif',
    "--font-mono": '"JetBrains Mono", ui-monospace, monospace',
}


class SystemProfileNotFoundError(Exception):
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
