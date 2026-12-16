# Coding standards

Read by the reviewer agent against a diff. Mechanical rules live in `./check`; a red check is a blocking finding. This file holds only the judgement calls.

`./check` enforces: ruff, mypy, pytest (incl. `test_read_purity.py`: GET routes never write), eslint (suppressions need a `--` reason; effect-reset rules are errors), tsc, vitest, `jscpd` (any 8-line clone fails), and `scripts/check_standards.py` (`noqa` reasons, no `# noqa: S101` in `backend/omen/`, hard-coded glossary terms including lowercase prose, gitignored source files, `set-state-in-effect` suppression ratchet, file-length warnings). Extend the check when a rule becomes mechanical.

## Review checklist

Every item is a **blocking** finding unless marked otherwise.

### Source of truth
- Markdown on disk is canonical (ADR-0001). A rewrite of an entity file preserves hand-edited preamble, custom headings, and non-standard list formats. A new entity field needs a round-trip test against a hand-edited file.

### Fail closed
- Visibility tags and `:::dm-only` fences are parsed only in `spoiler_gate.py`; a second regex for either is a finding. Anything deciding visibility denies on unknown or malformed input, and NPC-facing prompts read fields only through `npc_view` (`npc_context.py`), so a new entity field is hidden until added to `NPC_VISIBLE_FIELDS`. Every request model validates against the ADR-0002 grammar at the boundary.
- Paths, slugs, `api_base`, and tier keys from requests are validated before use. Each validator has a test for the rejected case.

### Reuse
- Before adding a helper, constant table, or UI primitive, search for one that does the same job in different words (frontmatter parsing, section lists, CRUD, guards, response handling, HTTP/LLM call setup, form fields). `jscpd` catches textual clones; the reviewer catches paraphrased ones and single-use wrapper aliases. Extend the original.
- When a refactor introduces a replacement (a context like `useTerms()`, a shared module, a new hook), remove the superseded prop-threading, dead constants, and single-use escape hatches in the same diff.
- Frontend calls go through `src/api.ts`, which owns status handling (including 204).

### Routes
- Route handlers translate HTTP to and from a module call; they do not gather context, pick models, or run streams. NPC turns live in `npc_turn.py` and are tested there with fake LLM/TTS adapters.

### Tests
- A bug fix lands with a test that fails without the fix.
- A new API route has success, validation-failure, and not-found tests.

### Frontend
- UI follows `docs/ui-design-system.md`. Interactive widgets use the correct complete ARIA pattern or native elements; partial patterns (tabs without tabpanel/keyboard) are findings.
- State that resets on a key change uses a `key` prop or derived state, not an effect. The existing `eslint-disable` sites are debt: touching one means removing it.

### Terminology
- User-facing labels come from the active System Profile terminology (`resolveTerm`, see `GLOSSARY.md`). The check catches glossary words in literals; the reviewer catches labels that should be glossary terms but are not yet.

### Size
- A file past 600 lines (check warning) that grows in the diff is split in that diff, unless the change is a pure move.

## Suppressions
- The check enforces that a reason is present; the reviewer verifies the reason is true.
