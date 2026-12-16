# Glossary

## Campaign

A persistent, living tabletop RPG world and its ongoing story, stored as a collection of Markdown files. A campaign has an active **System Profile** (which the **DM** can switch with confirmation) and evolves across multiple **Sessions**.

## DM (Dungeon Master)

The sole human user of Omen. The DM prepares, runs, and reviews **Sessions**, controls **NPC** speech triggers, and owns all campaign notes.

## System Profile

A pluggable configuration (and optional **Rulebooks**) that defines the tone, terminology, and templates for a specific tabletop RPG ruleset (e.g., D&D, Mörk Borg, Cy_Borg) without altering Omen's ruleset-agnostic core.

## Spoiler Gate

A backend-enforced visibility boundary that strips restricted content (such as `dm-only` notes) from AI context before generating **NPC** dialogue or speech, preventing accidental leaks to players.

## Visibility Tag

The label on a **Campaign** note or entity that says who may see it: everyone (`public`), only the **DM** (`dm-only`), or one **NPC** (`npc:<id>`). The **Spoiler Gate** reads it; a tag it does not recognise counts as `dm-only`.

## Rulebook

A source document (PDF, Markdown, or text) attached to a **System Profile** and indexed locally so the AI can retrieve rules and lore on demand.

## Session

A single play unit within a **Campaign**, consisting of pre-session prep, live play logs/transcripts, and post-session recap notes.

## NPC (Non-Player Character)

A character controlled by the **DM** or voiced by the AI, defined by a Markdown profile containing their voice configuration, relationships, and **Spoiler Gate**-filtered knowledge.

## Plot Thread

A tracked narrative arc within a **Campaign** that records what has happened, active tensions, and possible future developments ("what might happen").
