## Agent skills

### Issue tracker

Issues and specs are tracked in GitHub Issues (`rendarth/omen`) via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Worktrees

Every issue is implemented in its own git worktree at `.worktrees/issue-<number>-<slug>` on branch `<type>/issue-<number>-<slug>` (`fix`, `feat`, `refactor`, `docs`, `chore`) using Conventional Commits. See `docs/agents/worktrees.md`.

### Triage labels

Uses the five canonical triage labels (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout (`GLOSSARY.md` and `docs/adr/` at the repo root). See `docs/agents/domain.md`.

### UI design system

All frontend work must follow `docs/ui-design-system.md` (editorial tabletop-notebook aesthetic, anti-AI-slop rules, System Profile theming, and Spoiler Gate visual language).

### Checks and standards

Run `./check` (ruff, mypy, pytest, eslint, tsc, vitest, jscpd duplication, `scripts/check_standards.py`) until green before handing work back; the pre-commit hook and CI run it too. After a fresh clone run `git config core.hooksPath .githooks`. Reviewers apply `CODING_STANDARDS.md`.

Target Python is `>=3.11` (CI also runs 3.14); avoid APIs newer than 3.11 unless guarded.
