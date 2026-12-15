# 1. Markdown Files as Source of Truth

Date: 2026-12-14

## Status

Accepted

## Context

Omen manages living tabletop RPG **Campaigns**, **Sessions**, **NPCs**, **Locations/Factions**, and **Plot Threads**. The **DM** wants all notes stored in Markdown so they remain portable, human-readable, and editable outside Omen (e.g., in Obsidian or a text editor). At the same time, Omen needs fast full-text search, relationship lookups, and **Rulebook** retrieval.

## Decision

The filesystem (a mounted directory of Markdown files with YAML frontmatter) is the **sole source of truth** for all campaign data. Any database (such as SQLite with FTS) is strictly a **rebuildable index and cache** derived from the Markdown files on disk.

## Consequences

- **Pros**: Zero vendor lock-in; DMs can edit, back up, or version-control campaigns with Git/Obsidian directly; deleting the database never loses campaign state.
- **Cons**: Writes from the UI must serialize cleanly to Markdown + frontmatter without clobbering manual edits, and the index must watch or rescan the filesystem to stay in sync.
