"""Deterministic, pure-function RPG dice expression parser and evaluator."""

from __future__ import annotations

import re
import secrets
from collections.abc import Callable
from typing import Literal

from pydantic import BaseModel, Field

DiceRng = Callable[[int], int]

MAX_DICE_PER_TERM = 100
MAX_SIDES = 1000
MAX_EXPLOSIONS_PER_DIE = 50

_TERM_RE = re.compile(
    r"""
    (?P<sign>[+-])?
    (?:
        (?P<count>\d*)
        [dD]
        (?P<sides>\d+)
        (?P<explode>!) ?
        (?P<kd>(?:kh|kl|dh|dl)\d+)?
        (?P<explode_after>!) ?
        |
        (?P<const>\d+)
    )
    """,
    re.VERBOSE | re.IGNORECASE,
)


class DiceNotationError(ValueError):
    """Raised when a dice expression cannot be parsed or violates bounds."""


class DieRoll(BaseModel):
    sides: int
    value: int
    kept: bool = True
    dropped: bool = False
    exploded: bool = False
    is_crit: bool = False
    is_fumble: bool = False


class DiceTermResult(BaseModel):
    sign: Literal[1, -1]
    kind: Literal["dice", "modifier"]
    count: int | None = None
    sides: int | None = None
    keep_drop: str | None = None
    exploding: bool = False
    rolls: list[DieRoll] = Field(default_factory=list)
    value: int | None = None
    subtotal: int


class DiceRollResponse(BaseModel):
    expression: str
    label: str | None = None
    terms: list[DiceTermResult]
    rolls: list[DieRoll]
    modifier: int
    total: int
    appended_to_session: bool = False


class DiceRollRequest(BaseModel):
    expression: str = Field(..., min_length=1, max_length=200)
    label: str | None = Field(default=None, max_length=120)
    campaign_id: str | None = None
    session_id: str | None = None
    append_to_session: bool = False


class DiceAppendRequest(BaseModel):
    campaign_id: str = Field(..., min_length=1)
    session_id: str = Field(..., min_length=1)
    roll: DiceRollResponse


def _default_rng(sides: int) -> int:
    return secrets.randbelow(sides) + 1


def _roll_single_die(sides: int, rng: DiceRng, *, exploded: bool = False) -> DieRoll:
    value = rng(sides)
    return DieRoll(
        sides=sides,
        value=value,
        kept=True,
        dropped=False,
        exploded=exploded,
        is_crit=value == sides,
        is_fumble=value == 1,
    )


def _apply_keep_drop(rolls: list[DieRoll], keep_drop: str) -> list[DieRoll]:
    op = keep_drop[:2].lower()
    n = int(keep_drop[2:])
    if n < 1 or n > len(rolls):
        raise DiceNotationError(
            f"Keep/drop count '{keep_drop}' must be between 1 and {len(rolls)}."
        )

    # Sort indices by (value, original index) for deterministic tie-breaking.
    indexed = list(enumerate(rolls))
    if op == "kh":
        keep_indices = {
            idx for idx, _ in sorted(indexed, key=lambda p: (p[1].value, -p[0]), reverse=True)[:n]
        }
    elif op == "kl":
        keep_indices = {idx for idx, _ in sorted(indexed, key=lambda p: (p[1].value, p[0]))[:n]}
    elif op == "dh":
        drop_indices = {
            idx for idx, _ in sorted(indexed, key=lambda p: (p[1].value, -p[0]), reverse=True)[:n]
        }
        keep_indices = set(range(len(rolls))) - drop_indices
    elif op == "dl":
        drop_indices = {idx for idx, _ in sorted(indexed, key=lambda p: (p[1].value, p[0]))[:n]}
        keep_indices = set(range(len(rolls))) - drop_indices
    else:  # pragma: no cover - guarded by regex
        raise DiceNotationError(f"Unsupported keep/drop modifier '{keep_drop}'.")

    return [
        r.model_copy(update={"kept": i in keep_indices, "dropped": i not in keep_indices})
        for i, r in enumerate(rolls)
    ]


def roll_expression(
    expression: str,
    *,
    label: str | None = None,
    rng: DiceRng | None = None,
) -> DiceRollResponse:
    """Parse and evaluate a standard RPG dice expression."""
    cleaned = re.sub(r"\s+", "", expression.strip())
    if not cleaned:
        raise DiceNotationError("Dice expression cannot be empty.")

    roll_fn = rng if rng is not None else _default_rng

    pos = 0
    terms: list[DiceTermResult] = []
    all_rolls: list[DieRoll] = []
    modifier_total = 0
    grand_total = 0

    while pos < len(cleaned):
        match = _TERM_RE.match(cleaned, pos)
        if not match or match.end() == pos:
            raise DiceNotationError(
                f"Invalid dice notation near '{cleaned[pos:]}' in '{expression}'."
            )

        sign_str = match.group("sign")
        if pos > 0 and sign_str is None:
            raise DiceNotationError(
                f"Expected '+' or '-' before '{cleaned[pos:]}' in '{expression}'."
            )
        sign: Literal[1, -1] = -1 if sign_str == "-" else 1

        if match.group("const") is not None:
            val = int(match.group("const"))
            subtotal = sign * val
            terms.append(
                DiceTermResult(
                    sign=sign,
                    kind="modifier",
                    value=val,
                    subtotal=subtotal,
                )
            )
            modifier_total += subtotal
            grand_total += subtotal
        else:
            count_str = match.group("count")
            count = int(count_str) if count_str else 1
            sides = int(match.group("sides"))
            exploding = bool(match.group("explode") or match.group("explode_after"))
            keep_drop_raw = match.group("kd")
            keep_drop = keep_drop_raw.lower() if keep_drop_raw else None

            if count < 1 or count > MAX_DICE_PER_TERM:
                raise DiceNotationError(
                    f"Dice count {count} must be between 1 and {MAX_DICE_PER_TERM}."
                )
            if sides < 1 or sides > MAX_SIDES:
                raise DiceNotationError(f"Die sides {sides} must be between 1 and {MAX_SIDES}.")
            if exploding and sides < 2:
                raise DiceNotationError("Exploding dice require at least 2 sides (d2+).")

            term_rolls: list[DieRoll] = []
            for _ in range(count):
                die = _roll_single_die(sides, roll_fn, exploded=False)
                term_rolls.append(die)
                if exploding:
                    explosions = 0
                    while die.value == sides and explosions < MAX_EXPLOSIONS_PER_DIE:
                        die = _roll_single_die(sides, roll_fn, exploded=True)
                        term_rolls.append(die)
                        explosions += 1

            if keep_drop is not None:
                term_rolls = _apply_keep_drop(term_rolls, keep_drop)

            kept_sum = sum(r.value for r in term_rolls if r.kept)
            subtotal = sign * kept_sum
            terms.append(
                DiceTermResult(
                    sign=sign,
                    kind="dice",
                    count=count,
                    sides=sides,
                    keep_drop=keep_drop,
                    exploding=exploding,
                    rolls=term_rolls,
                    subtotal=subtotal,
                )
            )
            all_rolls.extend(term_rolls)
            grand_total += subtotal

        pos = match.end()

    if not terms:
        raise DiceNotationError(f"Invalid dice expression '{expression}'.")

    return DiceRollResponse(
        expression=cleaned,
        label=label.strip() if label and label.strip() else None,
        terms=terms,
        rolls=all_rolls,
        modifier=modifier_total,
        total=grand_total,
        appended_to_session=False,
    )


def format_roll_markdown(result: DiceRollResponse) -> str:
    """Format a dice roll as a concise Markdown bullet for a Session's play log."""
    parts: list[str] = []
    for r in result.rolls:
        token = f"{r.value}!" if r.exploded else str(r.value)
        if r.dropped:
            token = f"~~{token}~~"
        parts.append(token)
    rolls_str = ", ".join(parts)
    label_prefix = f"**{result.label}** — " if result.label else ""
    detail = f" [{rolls_str}]" if rolls_str else ""
    return f"- 🎲 {label_prefix}`{result.expression}` → **{result.total}**{detail}"
