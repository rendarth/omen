#!/usr/bin/env bash
set -euo pipefail

if [[ $# -lt 2 || $# -gt 3 ]]; then
  echo "Usage: $0 <branch> <worktree-path> [base-ref]" >&2
  echo "Example: $0 feat/issue-42-widget .worktrees/issue-42-widget main" >&2
  exit 1
fi

BRANCH="$1"
WORKTREE_PATH="$2"
BASE_REF="${3:-}"

REPO_ROOT="$(git rev-parse --show-toplevel)"

if git show-ref --verify --quiet "refs/heads/${BRANCH}"; then
  git worktree add "${WORKTREE_PATH}" "${BRANCH}"
elif [[ -n "${BASE_REF}" ]]; then
  git worktree add -b "${BRANCH}" "${WORKTREE_PATH}" "${BASE_REF}"
else
  git worktree add -b "${BRANCH}" "${WORKTREE_PATH}"
fi

ABS_WT="$(cd "${WORKTREE_PATH}" && pwd)"

if [[ -d "${REPO_ROOT}/omen/backend/.venv" && ! -e "${ABS_WT}/omen/backend/.venv" ]]; then
  ln -s "${REPO_ROOT}/omen/backend/.venv" "${ABS_WT}/omen/backend/.venv"
fi

if [[ -d "${REPO_ROOT}/omen/frontend/node_modules" && ! -e "${ABS_WT}/omen/frontend/node_modules" ]]; then
  ln -s "${REPO_ROOT}/omen/frontend/node_modules" "${ABS_WT}/omen/frontend/node_modules"
fi

echo "Worktree ready at ${ABS_WT} on branch ${BRANCH}."
