"""Off-script divergence detection comparing Session play logs/recaps against the Adventure Rail."""

from __future__ import annotations

import re
from typing import TYPE_CHECKING

from pydantic import BaseModel, Field

if TYPE_CHECKING:
    from omen.adventure_rail import AdventureRailDetail
    from omen.models import SessionDetail

_OFF_SCRIPT_MARKERS = (
    "off-script",
    "off script",
    "tangent",
    "ignored the hook",
    "ignored hook",
    "abandoned",
    "detour",
    "went rogue",
    "derailed",
)

_STOPWORDS = frozenset(
    {
        "the",
        "and",
        "for",
        "with",
        "into",
        "from",
        "that",
        "this",
        "their",
        "about",
        "meet",
        "find",
        "enter",
        "reach",
    }
)


class OffScriptDetection(BaseModel):
    """Result of comparing a Session's play log and recap against the active Adventure Rail."""

    off_script: bool
    reason: str = ""
    diverged_beats: list[str] = Field(default_factory=list)


def _extract_keywords(text: str) -> set[str]:
    words = re.findall(r"[a-z0-9]{4,}", text.lower())
    return {w for w in words if w not in _STOPWORDS}


def detect_off_script(
    session: SessionDetail,
    rail: AdventureRailDetail | None,
) -> OffScriptDetection | None:
    """Analyze a Session's play log and recap against active Adventure Rail beats."""
    if rail is None or not rail.beats:
        return None

    active_beats = [b for b in rail.beats if b.status in ("pending", "in_progress")]
    active_titles = [b.title for b in active_beats]

    if rail.rail_state == "tangent":
        return OffScriptDetection(
            off_script=True,
            reason="Campaign Adventure Rail is currently in tangent state.",
            diverged_beats=active_titles,
        )

    combined = f"{session.play_log}\n{session.recap}".strip()
    if not combined:
        return OffScriptDetection(
            off_script=False,
            reason="No play log or recap recorded yet to evaluate against the Adventure Rail.",
            diverged_beats=[],
        )

    lowered = combined.lower()
    for marker in _OFF_SCRIPT_MARKERS:
        if marker in lowered:
            return OffScriptDetection(
                off_script=True,
                reason=f"Session log/recap indicates off-script divergence ('{marker}').",
                diverged_beats=active_titles,
            )

    if not active_beats:
        return OffScriptDetection(
            off_script=False,
            reason="All Adventure Rail beats are already resolved.",
            diverged_beats=[],
        )

    session_words = _extract_keywords(combined)
    matched_any = False
    for beat in active_beats:
        beat_words = _extract_keywords(beat.title)
        if beat_words and (beat_words & session_words):
            matched_any = True
            break

    if not matched_any:
        return OffScriptDetection(
            off_script=True,
            reason=("Session play log and recap do not reference any active Adventure Rail beats."),
            diverged_beats=active_titles,
        )

    return OffScriptDetection(
        off_script=False,
        reason="Session aligns with active Adventure Rail beats.",
        diverged_beats=[],
    )
