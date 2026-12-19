### Issue tracker

Issues and specs are tracked in GitHub Issues (`rendarth/omen`) via the `gh` CLI. See `omen/docs/agents/issue-tracker.md`.

### Branching & Worktrees

Work **sequentially on one branch at a time** (or directly on `main` for interactive sessions) unless the user explicitly asks for parallel worktrees. Always `git fetch origin main` and branch new work from `origin/main` (never from a stale local `main` or a prior feature branch), and rebase onto `origin/main` before pushing a PR (enforced by `.githooks/pre-push`). Only create git worktrees (`.worktrees/issue-<number>-<slug>`) when parallel work is explicitly requested, and remove them immediately after merge. See `omen/docs/agents/worktrees.md`.

### Triage labels

Uses the five canonical triage labels (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `omen/docs/agents/triage-labels.md`.

### Domain docs

Single-context layout (`omen/GLOSSARY.md` and `omen/docs/adr/`). See `omen/docs/agents/domain.md`.

### UI design system

All frontend work must follow `omen/docs/ui-design-system.md` (editorial tabletop-notebook aesthetic, anti-AI-slop rules, System Profile theming, and Spoiler Gate visual language). Declared CSS tokens live in `omen/frontend/src/index.css`.

### Checks and standards

Run `./omen/check` until green before handing work back; the pre-commit hook runs `./omen/check --fast` and pre-push/CI run the full `./omen/check`. Issue references in commit messages must use `Fixes #N` or `Closes #N` (never bare `(#N)`). After a fresh clone run `git config core.hooksPath .githooks`. Reviewers apply `omen/CODING_STANDARDS.md`.
