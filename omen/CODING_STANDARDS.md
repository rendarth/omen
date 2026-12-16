# Coding standards

Read by the reviewer agent against a diff. Mechanical rules live in `./check` (ruff, mypy, eslint, tsc, tests); a red check is a blocking finding. This file holds only the judgement calls.

## Review checklist

Every item is a **blocking** finding unless marked otherwise.

### Source of truth
- Markdown on disk is canonical (ADR-0001). A rewrite of an entity file preserves hand-edited preamble, custom headings, and non-standard list formats. A new entity field needs a round-trip test against a hand-edited file.

### Fail closed
- Anything deciding visibility (Spoiler Gate, `visibility` tags, `npc:<id>` scope) denies on unknown or malformed input. Every request model validates against the ADR-0002 grammar at the boundary.
- Paths, slugs, `api_base`, and tier keys from requests are validated before use. Each validator has a test for the rejected case.

### Side effects
- Read paths are pure: only write paths create directories, files, or DB rows.

### Reuse
- Search for an existing helper before adding one (frontmatter parsing, CRUD, guards, API response handling). A near-copy of an existing function is a finding; extend the original.
- Frontend calls go through `src/api.ts`, which owns status handling (including 204).

### Tests
- A bug fix lands with a test that fails without the fix.
- A new API route has success, validation-failure, and not-found tests.

### Frontend
- UI follows `docs/ui-design-system.md`. Interactive widgets use the correct complete ARIA pattern or native elements; partial patterns (tabs without tabpanel/keyboard) are findings.
- Effects that reset state on a key change are `warn` in eslint today; new ones prefer a `key` prop or derived state.

### Terminology
- User-facing labels come from the active System Profile terminology, not hard-coded strings (see `GLOSSARY.md`).

## Suppressions
- A `noqa` or `eslint-disable` carries a reason on the same line. Reviewer checks the reason is true.
