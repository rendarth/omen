"""Pydantic models for Bestiary entries and drafting."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

from omen.validation import NonBlankStr

BestiarySource = Literal["system_profile", "override", "campaign"]


class BestiaryEntryWrite(BaseModel):
    slug: str | None = None
    name: NonBlankStr = Field(..., min_length=1, max_length=200)
    role: str = Field(default="", max_length=120)
    threat_value: float = Field(default=1.0, ge=0.0)
    max_hp: int = Field(..., ge=1)
    hp_dice: str | None = None
    defense: str | int | None = None
    attacks: list[str] = Field(default_factory=list)
    stats: dict[str, Any] = Field(default_factory=dict)
    tags: list[str] = Field(default_factory=list)
    notes: str = ""


class BestiaryEntryDetail(BaseModel):
    id: str
    slug: str
    name: str
    role: str = ""
    threat_value: float = 1.0
    max_hp: int
    hp_dice: str | None = None
    defense: str | int | None = None
    attacks: list[str] = Field(default_factory=list)
    stats: dict[str, Any] = Field(default_factory=dict)
    tags: list[str] = Field(default_factory=list)
    notes: str = ""
    source: BestiarySource
    markdown: str = ""


class BestiaryDraftRequest(BaseModel):
    prompt: NonBlankStr = Field(..., min_length=1, max_length=2000)
    use_rulebooks: bool = True
    model: str | None = None


class BestiaryDraftResponse(BaseModel):
    draft: BestiaryEntryWrite
    rulebook_citations: list[str] = Field(default_factory=list)
