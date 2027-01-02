"""Shared Pydantic field validators."""

from __future__ import annotations

from typing import Annotated

from pydantic import AfterValidator


def _require_non_blank(value: str) -> str:
    if not value.strip():
        raise ValueError("value must not be blank")
    return value


NonBlankStr = Annotated[str, AfterValidator(_require_non_blank)]
