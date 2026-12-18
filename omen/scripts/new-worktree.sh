#!/usr/bin/env bash
# Create a git worktree branched from origin/main and symlink .venv & node_modules.
# Usage: omen/scripts/new-worktree.sh <branch> <worktree-slug>
set -euo pipefail

if [ $# -ne 2 ]; then
  echo "Usage: $0 <branch> <worktree-slug>" >&2
  exit 1
fi

BRANCH="$1"
SLUG="$2"
REPO_ROOT="$(git rev-parse --show-toplevel)"
WT_DIR="$REPO_ROOT/.worktrees/$SLUG"

git -C "$REPO_ROOT" fetch -q origin main
git -C "$REPO_ROOT" worktree add -q "$WT_DIR" -b "$BRANCH" origin/main

if [ -d "$REPO_ROOT/omen/backend/.venv" ]; then
  ln -sfn "$REPO_ROOT/omen/backend/.venv" "$WT_DIR/omen/backend/.venv"
fi
if [ -d "$REPO_ROOT/omen/frontend/node_modules" ]; then
  ln -sfn "$REPO_ROOT/omen/frontend/node_modules" "$WT_DIR/omen/frontend/node_modules"
fi

echo "Created worktree at $WT_DIR on branch $BRANCH"
