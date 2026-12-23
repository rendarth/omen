# Coding standards

Read by the reviewer agent against a diff. Mechanical rules live in `./check` (linters, types, tests, `jscpd`, and `scripts/check_standards.py`); a red check is a blocking finding. This file holds only the judgement calls. Extend `./check` whenever a new rule becomes mechanical.

## Review checklist

Every item is a **blocking** finding unless marked otherwise.

### Source of truth
- Markdown on disk is canonical (ADR-0001). A rewrite of an entity file preserves hand-edited preamble, custom headings, and non-standard list formats. A new entity field needs a round-trip test against a hand-edited file.

### Fail closed
- Anything deciding visibility denies on unknown or malformed input, and NPC-facing prompts read fields only through `npc_view` (`npc_context.py`), so a new entity field is hidden until added to `NPC_VISIBLE_FIELDS`.
- Paths, slugs, `api_base`, and tier keys from requests are validated before use. Each validator has a test for the rejected case.

### Reuse
- Before adding a helper, constant table, or UI primitive, search for one that does the same job in different words (frontmatter parsing, section lists, CRUD, guards, response handling, HTTP/LLM call setup, form fields). `jscpd` catches textual clones; the reviewer catches paraphrased ones and single-use wrapper aliases. Extend the original.
- When introducing a shared layout shell (e.g. `SplitLedgerFolio`), export its shared CRUD hook and menu/banner primitives in the same commit so parallel feature slices reuse them instead of duplicating handlers across sibling views.
- When a refactor introduces a replacement (a context like `useTerms()`, a shared module, a new hook), remove the superseded prop-threading, dead constants, and single-use escape hatches in the same diff.

### Routes
- Route handlers translate HTTP to and from a module call; they do not gather context, pick models, or run streams. NPC turns live in `npc_turn.py` and are tested there with fake LLM/TTS adapters.
- Routes calling external services (LLM, TTS, Ollama, provider key checks) catch upstream/network errors and return `502` rather than letting them bubble as `500`.

### Tests
- A bug fix lands with a test that fails without the fix.
- A new API route has success, validation-failure, and not-found tests.
- Frontend tests that mock API payloads match the real backend response shape; when a frontend test asserts a specific payload detail (e.g. frontmatter or a new field), a backend API test asserts the same contract.
- Visibility-gated features test every tag class they branch on: `public`, `npc:<self>`, `npc:<other>`, and `dm-only` (plus malformed input on the backend).

### Frontend
- UI follows `docs/ui-design-system.md`. Interactive widgets use the correct complete ARIA pattern or native elements; partial patterns (tabs without tabpanel/keyboard) are findings.
- Solid accent/danger buttons use `PRIMARY_BTN_STYLE` (`color: "var(--bg-canvas)"`), never `#ffffff` with `// color-ok` (bright System Profile accents like `mork-borg`, `cy-borg`, and `dnd5e` fail contrast against white).
- State that resets on a key change uses a `key` prop or derived state, not an effect. The existing `eslint-disable` sites are debt: touching one means removing it.
- Mechanical checks in `scripts/check_standards.py` enforce that every `var(--...)` CSS token is declared in `frontend/src/index.css` and that `frontend/src/` uses `OMEN_`-prefixed env-var names (`OMEN_OLLAMA_BASE_URL`, `OMEN_LOCAL_TTS_URL`, `OMEN_PIPER_MODEL`).

### Terminology
- User-facing labels come from the active System Profile terminology (`resolveTerm`, see `GLOSSARY.md`). The check catches glossary words in literals; the reviewer catches labels that should be glossary terms but are not yet.

### Commits & issues
- Any commit that references a GitHub issue uses a GitHub closing keyword (`Closes #<n>` / `Fixes #<n>` / `Resolves #<n>`, one per issue: e.g. `closes #10, closes #15`) rather than a bare `(#<n>)` reference (enforced by `.githooks/commit-msg` and CI).
- Use `Closes #<n>` only when every acceptance criterion on `#<n>` is satisfied; partial work uses `Part of #<n>`.

## Suppressions
- The check enforces that a reason is present; the reviewer verifies the reason is true.
