from omen.models import SystemProfile

BASE_DARK_THEME: dict[str, str] = {
    "--bg-canvas": "#0d0f14",
    "--bg-surface": "#151821",
    "--bg-elevated": "#1d222e",
    "--border-subtle": "#2a3040",
    "--text-primary": "#f3f4f6",
    "--text-secondary": "#a1a8b8",
    "--text-muted": "#6b7280",
    "--accent-primary": "#d97706",
    "--accent-hover": "#f59e0b",
    "--accent-subtle": "rgba(217, 119, 6, 0.14)",
    "--danger": "#ef4444",
}


class SystemProfileNotFoundError(Exception):
    pass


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
) -> SystemProfile:
    return SystemProfile(
        id=id,
        name=name,
        description=description,
        tone=tone,
        terminology=terminology,
        templates=templates,
        theme_overrides=theme_overrides,
        resolved_theme=resolve_theme(theme_overrides),
    )


_BUILTIN_PROFILES: list[SystemProfile] = [
    _build_profile(
        id="generic",
        name="Generic (Default)",
        description="Ruleset-agnostic dark-mode-first workspace for any tabletop RPG.",
        tone="Neutral, adaptable, and grounded.",
        terminology={
            "dm": "Dungeon Master",
            "npc": "NPC",
            "session": "Session",
            "plot_thread": "Plot Thread",
        },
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
            "npc": "Non-Player Character",
            "session": "Session",
            "plot_thread": "Quest Thread",
        },
        templates={
            "session": "# Session\n\n## Adventure Hooks\n\n## Encounters\n\n## Chronicle\n",
            "npc": "# NPC\n\n## Ancestry & Role\n\n## Mannerisms & Voice\n\n## Secrets (dm-only)\n",
            "plot_thread": "# Quest Thread\n\n## Current Rumors\n\n## Factions Involved\n\n## Escalation\n",
        },
        theme_overrides={
            "--bg-canvas": "#110e10",
            "--bg-surface": "#1a1518",
            "--bg-elevated": "#241d21",
            "--border-subtle": "#3a2b31",
            "--accent-primary": "#c88a2e",
            "--accent-hover": "#e3a642",
            "--accent-subtle": "rgba(200, 138, 46, 0.16)",
        },
    ),
    _build_profile(
        id="mork-borg",
        name="Mörk Borg",
        description="Doom-metal OSR apocalypse in pitch black and acid yellow.",
        tone="Bleak, doomed, grotesque, and darkly poetic.",
        terminology={
            "dm": "Game Master",
            "npc": "Wretch",
            "session": "Doom",
            "plot_thread": "Misery",
        },
        templates={
            "session": "# Doom\n\n## Active Miseries\n\n## Omens & Encounters\n\n## Aftermath\n",
            "npc": "# Wretch\n\n## Appearance & Voice\n\n## Desperation\n\n## Hidden Rot (dm-only)\n",
            "plot_thread": "# Misery\n\n## Signs of the End\n\n## Who Suffers\n\n## Worse Yet\n",
        },
        theme_overrides={
            "--bg-canvas": "#080808",
            "--bg-surface": "#121212",
            "--bg-elevated": "#1c1c1c",
            "--border-subtle": "#333300",
            "--accent-primary": "#ffe800",
            "--accent-hover": "#fff159",
            "--accent-subtle": "rgba(255, 232, 0, 0.15)",
        },
    ),
    _build_profile(
        id="cy-borg",
        name="Cy_Borg",
        description="Nano-infested cyberpunk dystopia in deep void black and neon cyan.",
        tone="Gritty, corporate-hostile, frantic, and chrome-scarred.",
        terminology={
            "dm": "Game Master",
            "npc": "Contact",
            "session": "Run",
            "plot_thread": "Contract",
        },
        templates={
            "session": "# Run\n\n## Target & Payout\n\n## Security & Threats\n\n## Fallout\n",
            "npc": "# Contact\n\n## Handle & Voice\n\n## Allegiance\n\n## Burn Notice (dm-only)\n",
            "plot_thread": "# Contract\n\n## Feed Chatter\n\n## Corp Heat\n\n## Blowback\n",
        },
        theme_overrides={
            "--bg-canvas": "#070b10",
            "--bg-surface": "#0e1520",
            "--bg-elevated": "#152030",
            "--border-subtle": "#1f354d",
            "--accent-primary": "#00e5ff",
            "--accent-hover": "#5cefff",
            "--accent-subtle": "rgba(0, 229, 255, 0.14)",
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
            raise SystemProfileNotFoundError(
                f"System Profile '{profile_id}' not found."
            )
        return profile
