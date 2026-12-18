### Issue tracker

Issues and specs are tracked in GitHub Issues (`rendarth/omen`) via the `gh` CLI. See `omen/docs/agents/issue-tracker.md`.

### Worktrees

Always `git fetch origin main` and branch new work from `origin/main` (never from a stale local `main` or a prior feature branch, since GitHub squash-merges cause false conflicts). Parallel and Sandcastle runs implement each issue in its own git worktree at `.worktrees/issue-<number>-<slug>` on branch `<type>/issue-<number>-<slug>` (`fix`, `feat`, `refactor`, `docs`, `chore`) using Conventional Commits. Interactive runs may commit directly to `main`. Always remove a worktree and delete its local branch immediately after it is merged and no longer needed. Bootstrap a worktree with `omen/scripts/new-worktree.sh <branch> <slug>` (symlinks `.venv` and `node_modules`). See `omen/docs/agents/worktrees.md`.

### Triage labels

Uses the five canonical triage labels (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `omen/docs/agents/triage-labels.md`.

### Domain docs

Single-context layout (`omen/GLOSSARY.md` and `omen/docs/adr/`). See `omen/docs/agents/domain.md`.

### UI design system

All frontend work must follow `omen/docs/ui-design-system.md` (editorial tabletop-notebook aesthetic, anti-AI-slop rules, System Profile theming, and Spoiler Gate visual language). Declared CSS tokens live in `omen/frontend/src/index.css`.

### Checks and standards

Run `./omen/check` until green before handing work back; the pre-commit hook runs `./omen/check --fast` and pre-push/CI run the full `./omen/check`. Issue references in commit messages must use `Fixes #N` or `Closes #N` (never bare `(#N)`). After a fresh clone run `git config core.hooksPath .githooks`. Reviewers apply `omen/CODING_STANDARDS.md`.
