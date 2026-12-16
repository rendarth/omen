# Per-issue worktrees

Every GitHub issue is implemented in its own git worktree and branch. Do not make issue edits directly in the main working tree.

## Conventions

- **Location**: `.worktrees/<branch>` at the repo root (gitignored).
- **Branch name**: `issue-<number>-<slug>` (lowercase kebab-case, e.g. `issue-42-fix-tts`).
- **One issue per worktree**: keep each worktree scoped to a single issue so multiple issues can be developed, reviewed, or tested in parallel without switching branches or stashing.

## Lifecycle

### 1. Create a worktree for an issue

From the repo root, branch off the current integration/main branch (e.g. `HEAD` or `main`):

```bash
git worktree add -b issue-<number>-<slug> .worktrees/issue-<number>-<slug>
```

To base it on a specific branch or ref:

```bash
git worktree add -b issue-<number>-<slug> .worktrees/issue-<number>-<slug> <base-ref>
```

If the branch already exists:

```bash
git worktree add .worktrees/issue-<number>-<slug> issue-<number>-<slug>
```

### 2. Work inside the worktree

Run all edits, builds, tests, and commits inside `.worktrees/issue-<number>-<slug>`.

- Untracked local files (such as `.env`, `omen/backend/.venv`, or `omen/frontend/node_modules`) are not copied automatically by `git worktree add` — install or link them in the worktree as needed for the issue.
- Always verify you are in the worktree (`pwd` / `git branch --show-current`) before committing.

### 3. Inspect active worktrees

```bash
git worktree list
```

### 4. Clean up after merge

Once the issue branch is merged and closed, remove the worktree and delete the local branch from the repo root:

```bash
git worktree remove .worktrees/issue-<number>-<slug>
git branch -d issue-<number>-<slug>
git worktree prune
```
