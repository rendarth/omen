# Glossary

## Campaign

A persistent, living tabletop RPG world and its ongoing story, stored as a collection of Markdown files. A campaign has an active **System Profile** (which the **DM** can switch with confirmation), a default tone that layers on top of the System Profile's baseline tone, and evolves across multiple **Sessions** starting from **Session 0**.

## DM (Dungeon Master)

The sole human user of Omen. The DM prepares, runs, and reviews **Sessions**, controls **NPC** speech triggers, and owns all campaign notes.

## System Profile

A pluggable configuration (and optional **Sourcebooks**) that defines the tone, terminology, templates, stat schemas, roll tables, and encounter/difficulty rules for a specific tabletop RPG ruleset (e.g., D&D, Mörk Borg, Cy_Borg) without altering Omen's ruleset-agnostic core.

## Spoiler Gate

A backend-enforced visibility boundary that strips restricted content (such as `dm-only` notes) from AI context before generating **NPC** dialogue or speech, preventing accidental leaks to players.

## Visibility Tag

The label on a **Campaign** note or entity that says who may see it: everyone (`public`), only the **DM** (`dm-only`), or one **NPC** (`npc:<id>`). The **Spoiler Gate** reads it; a tag it does not recognise counts as `dm-only`.

## Sourcebook

A source document (PDF, Markdown, or text) stored in a global library and indexed locally, with optional lightweight role tags (such as `Rules`, `Bestiary`, `Adventure`, or `Setting`). A Sourcebook can be attached to any number of **System Profiles** and/or **Campaigns** to provide DM-facing context (rules, lore, monsters, or adventure baselines); it is `dm-only` by default and excluded from **NPC** dialogue by the **Spoiler Gate**.

## Session

A single play unit within a **Campaign**, consisting of pre-session prep, live play logs/transcripts, and post-session recap notes.

## NPC (Non-Player Character)

A character controlled by the **DM** or voiced by the AI, defined by a Markdown profile containing their voice configuration, relationships, stats, social difficulty tuning (which shapes both mechanical stats/DCs and AI roleplay posture), and **Spoiler Gate**-filtered knowledge.

## PC (Player Character)

A player's character tracked by the **DM** as a structured Markdown **Character Sheet** within a **Campaign**, following the active **System Profile**'s stat schema for reference, status tracking, and encounter balancing.

## Plot Thread

A tracked narrative arc within a **Campaign** that records what has happened, active tensions, and possible future developments ("what might happen").

## Quest

A concrete, player-facing objective within a **Campaign**—tracking its objective, quest giver, stakes/rewards, and status—managed separately from overarching **Plot Threads**.

## Bestiary

A lookup library of reusable monster and enemy stat-block templates scoped to a **System Profile** (optionally populated from **Sourcebooks**) and extensible with **Campaign**-local homebrew entries or overrides.

## Encounter

A balanced group of **Bestiary** enemies generated against the active **PC** party and **System Profile** balance rules, instantiated as individual combatants with mutable HP/statuses and savable to a **Session**.

## DM Synthesis

AI-assisted drafting and analysis generated for the currently open **Session** (prep or recap) or **Plot Thread** (next developments). Distinct from **Session** creation (such as generating a new next session), DM Synthesis produces a draft for the **DM** to review, copy, or append to their notes.

## Synthesis Agent

A **System Profile**-flavored AI persona—bundling a ruleset-specific display name, prompt style, and optional LLM model override—that the **DM** assigns to handle specific **DM Synthesis** roles (such as session synthesis or Session 0 hook synthesis).

## Adventure Rail

An editable baseline outline of key story beats extracted from an attached **Sourcebook** and stored in a **Campaign**'s Markdown files. Used during **Session** recap and next-session generation to track progress, detect when players go off-script, and preserve the original arc if the party follows a tangent.

## Tie-Back Hook

An optional narrative bridge generated for an off-script tangent **Session** that offers the **DM** a soft way to reconnect the party to a saved **Adventure Rail**—without forcing railroading if the players ignore the bait and continue their tangent.

## Plugin

An external extension installed by the **DM** to add capabilities to Omen—such as new **System Profiles**, **Synthesis Agents**, **Bestiary** importers, or transcription backends—without modifying Omen's core. Plugins are globally enabled or disabled, start disabled when newly discovered, and are isolated so a failing plugin does not disrupt Omen.

## Plugin Manifest

The declarative metadata file bundled with a **Plugin** that describes its identity, version compatibility, exposed **Extension Hooks**, and configurable settings (including secrets) so Omen can discover, validate, and render controls for the **Plugin** in Settings.

## Extension Hook

A defined integration point exposed by Omen's core that a **Plugin** can implement to extend specific behavior (such as a **System Profile**, **Synthesis Agent**, **Bestiary** importer, or transcription backend) while keeping core invariants like the **Spoiler Gate** enforced by Omen.
