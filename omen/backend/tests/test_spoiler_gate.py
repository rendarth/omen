import inspect

import pytest
from pydantic import BaseModel, ValidationError

import omen.models as omen_models
from omen.spoiler_gate import (
    DM_ONLY,
    PUBLIC,
    is_visible_to_npc,
    normalize_visibility,
    strip_restricted_markdown,
    unwrap_dm_only,
    validate_visibility,
    wrap_dm_only,
)


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        (None, PUBLIC),
        ("", PUBLIC),
        ("  ", PUBLIC),
        ("public", PUBLIC),
        ("DM-Only", DM_ONLY),
        ("NPC:Mira", "npc:mira"),
        ("Secret", DM_ONLY),
        ("dm_only", DM_ONLY),
        ("npc:", DM_ONLY),
        ("npc:has space", DM_ONLY),
        (123, DM_ONLY),
    ],
)
def test_normalize_visibility_fails_closed(raw: object, expected: str) -> None:
    assert normalize_visibility(raw) == expected


def test_validate_visibility_accepts_grammar_and_rejects_rest() -> None:
    assert validate_visibility("") == PUBLIC
    assert validate_visibility(" DM-Only ") == DM_ONLY
    assert validate_visibility("npc:mira") == "npc:mira"
    with pytest.raises(ValueError, match="visibility must be"):
        validate_visibility("secret")


@pytest.mark.parametrize(
    ("tag", "speaker", "visible"),
    [
        ("public", "mira", True),
        ("dm-only", "mira", False),
        ("npc:mira", "mira", True),
        ("npc:mira", "Mira", True),
        ("npc:vex", "mira", False),
        ("Secret", "mira", False),
        ("", "mira", True),
    ],
)
def test_is_visible_to_npc(tag: str, speaker: str, visible: bool) -> None:
    assert is_visible_to_npc(tag, speaker) is visible


def test_fence_wrap_unwrap_round_trip_is_idempotent() -> None:
    wrapped = wrap_dm_only("The duke is a lich.")
    assert wrapped == ":::dm-only\nThe duke is a lich.\n:::"
    assert unwrap_dm_only(wrapped) == "The duke is a lich."
    assert wrap_dm_only(unwrap_dm_only(wrapped)) == wrapped
    nested = f":::dm-only\n{wrapped}\n:::\ntrailing hand edit"
    assert unwrap_dm_only(nested) == "The duke is a lich.\ntrailing hand edit"
    assert wrap_dm_only("  ") == ""


def test_strip_removes_fences_comments_headings_and_foreign_npc_blocks() -> None:
    text = (
        "---\ntitle: x\n---\n"
        "Public line.\n"
        ":::dm-only\nfence secret\n:::\n"
        "<!-- dm-only -->comment secret<!-- /dm-only -->\n"
        "<!-- npc:vex -->vex secret<!-- /npc:vex -->\n"
        "<!-- npc:mira -->mira only<!-- /npc:mira -->\n"
        "## DM-Only Notes\nheading secret\n"
        "### Nested\nnested secret\n"
        "## Back In\nvisible again\n"
    )
    out = strip_restricted_markdown(text, "mira")
    assert "Public line." in out
    assert "mira only" in out
    assert "visible again" in out
    for secret in (
        "fence secret",
        "comment secret",
        "vex secret",
        "heading secret",
        "nested secret",
    ):
        assert secret not in out
    assert "title: x" not in out


def test_strip_without_speaker_drops_every_npc_scoped_block() -> None:
    out = strip_restricted_markdown("a <!-- npc:mira -->b<!-- /npc:mira --> c")
    assert "b" not in out.replace("a", "").replace("c", "")


@pytest.mark.parametrize("heading", ["DM only", "dm-only", "Why the DM only knows this"])
def test_any_heading_mentioning_dm_only_hides_its_section(heading: str) -> None:
    # Deliberate over-strip: losing context is cheaper than leaking a secret.
    assert "secret" not in strip_restricted_markdown(f"## {heading}\nsecret", "mira")


def test_all_input_models_validate_visibility_at_boundary() -> None:
    input_suffixes = ("Write", "Create", "Update", "Request")
    checked = [
        cls
        for name, cls in inspect.getmembers(omen_models, inspect.isclass)
        if cls.__module__ == omen_models.__name__
        and issubclass(cls, BaseModel)
        and name.endswith(input_suffixes)
        and "visibility" in cls.model_fields
    ]
    assert len(checked) >= 3
    for model_cls in checked:
        with pytest.raises(ValidationError) as exc_info:
            model_cls.model_validate({"visibility": "secret-invalid"})
        assert any(err["loc"] == ("visibility",) for err in exc_info.value.errors()), (
            f"{model_cls.__name__}.visibility must validate against ADR-0002 grammar"
        )


def test_wrap_dm_only_neutralizes_embedded_fences_from_appended_drafts() -> None:
    draft_with_fence = (
        "Existing secret.\n\n"
        "Draft part 1.\n"
        ":::\n"
        "## Leaked Heading\n"
        "Draft secret after closing fence."
    )
    wrapped = wrap_dm_only(draft_with_fence)
    doc = f"## Prep\nPublic prep.\n\n## DM-Only Notes\n\n{wrapped}\n"

    stripped = strip_restricted_markdown(doc, "mira")
    assert "Public prep." in stripped
    assert "Existing secret." not in stripped
    assert "Draft part 1." not in stripped
    assert "Leaked Heading" not in stripped
    assert "Draft secret after closing fence." not in stripped
