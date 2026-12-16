# 2. Backend-Enforced Spoiler Gate

Date: 2026-12-14

## Status

Accepted

## Context

Omen uses AI to voice **NPCs** during live **Sessions**. Campaign notes contain secrets meant only for the **DM** (`dm-only`) or specific **NPCs** (`npc:<id>`). Relying on LLM system-prompt instructions ("do not reveal secrets") is unreliable and prone to prompt injection or accidental leakage.

## Decision

Omen enforces a hard-coded **Spoiler Gate** in the Python/FastAPI backend. Before any context is assembled and sent to an LLM or TTS provider for an NPC turn, the backend strips all `dm-only` sections and any `npc:<id>` sections not belonging to the speaking NPC. If the speaking NPC's own visibility tag hides it from itself (`dm-only`, `npc:<other>`, or an unrecognized/malformed tag), the backend fails closed and refuses the live dialogue turn before streaming starts.

## Consequences

- **Pros**: Deterministic guarantee that restricted notes never enter the LLM's context window during live NPC speech; works identically across all LLM providers (cloud or local).
- **Cons**: Notes must use explicit visibility tags (`public`, `dm-only`, `npc:<id>`), and the Markdown parser must reliably separate tagged sections before context assembly.
