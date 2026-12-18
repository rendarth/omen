# Per-issue worktrees

Every GitHub issue is implemented in its own git worktree and branch. Do not make issue edits directly in the main working tree.

## Conventions

- **Branch name**: `<type>/issue-<number>-<slug>` (lowercase kebab-case), where `<type>` is one of:
  - `fix` — bug fixes (e.g. `fix/issue-42-tts-crash`)
  - `feat` — new features (e.g. `feat/issue-43-audio-queue`)
  - `refactor` — behavior-preserving restructuring
  - `docs` — documentation only
  - `chore` — tooling, deps, config, maintenance
- **Worktree location**: `.worktrees/issue-<number>-<slug>` at the repo root (gitignored). Keeping the directory flat avoids nested folders inside `.worktrees/`.
- **Commit messages**: Use [Conventional Commits](https://www.conventionalcommits.org/) with a GitHub closing keyword so merging to `main` actually closes the issue:
  - Final/closing commit: `<type>(<scope>): <short summary> (closes #<number>)` — or a `Closes #<number>` line in the commit footer (repeat the keyword for multiple issues: `closes #10, closes #15`; GitHub does **not** close issues on a bare `(#<number>)`).
  - Intermediate commits (if any): `<type>(<scope>): <short summary>` with `Refs #<number>` in the commit body/footer.
  - **Note on `check-commits`**: `./check` rejects `merge(...)` commit subjects and bare `(#<number>)` in commit subjects. When integrating branches, use `git merge --ff-only` (or a Conventional Commit such as `feat(<scope>): ...` with `Refs #<number>` in the body).
  - Examples: `fix(tts): handle empty audio buffer (closes #42)`, `feat(ui): add spoiler gate toggle (closes #43)`
- **One issue per worktree**: keep each worktree scoped to a single issue, and remove it as soon as the branch is merged so old trees never pile up.

## Lifecycle

### 1. Create a worktree for an issue

Always sync with `origin/main` first so you never branch from a stale local `main` or a previously squash-merged feature branch:

```bash
git fetch origin main && git branch -f main origin/main
```

Before creating a worktree, verify the issue still reproduces on `origin/main`; if already fixed, close the issue referencing the fixing commit instead.

From the repo root, use `omen/scripts/worktree-add.sh` (which wraps `git worktree add` and symlinks `omen/backend/.venv` and `omen/frontend/node_modules`), passing `origin/main` as the base ref:

```bash
./omen/scripts/worktree-add.sh <type>/issue-<number>-<slug> .worktrees/issue-<number>-<slug> origin/main
```

Or run `git worktree add` directly:

```bash
git worktree add -b <type>/issue-<number>-<slug> .worktrees/issue-<number>-<slug> [base-ref]
```

### 2. Work inside the worktree

Run all edits, builds, tests, and commits inside `.worktrees/issue-<number>-<slug>`.

- Untracked local files (such as `.env`, `omen/backend/.venv`, or `omen/frontend/node_modules`) are not copied automatically by `git worktree add` — install or link them in the worktree as needed for the issue.
- Always verify you are in the worktree (`pwd` / `git branch --show-current`) before committing.

### 3. Review changes for an issue

From inside the worktree (replace `main` with your target base branch if different):

```bash
git log --oneline main..HEAD      # commits for this issue only
git diff --stat main...HEAD       # summary of changed files
git diff main...HEAD              # full diff for this issue
```

### 4. Inspect active worktrees

```bash
git worktree list
```

### 5. Clean up after merge (required)

Immediately after a branch is merged (including squash-merged PRs) and no longer needed, remove its worktree and delete its local branch from the repo root so stale worktrees do not accumulate:

```bash
git worktree remove --force .worktrees/issue-<number>-<slug>   # --force handles untracked .venv/node_modules
git branch -D <type>/issue-<number>-<slug>                     # -D handles squash-merged branches
git worktree prune
```
