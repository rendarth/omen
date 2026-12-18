#!/usr/bin/env bash
# Shared Conventional Commits + closing-keyword validator.
# Used by .githooks/commit-msg, .githooks/pre-push, and .github/workflows/check.yml.
set -euo pipefail

PATTERN='^(feat|fix|refactor|docs|chore|test|build|ci)(\([a-z0-9._/-]+\))?(!)?: .+|^(Merge |Revert )'
BARE_ISSUE_RE='\(#([0-9]+)\)'
CLOSING_RE='([Cc]loses|[Ff]ixes|[Rr]esolves) #[0-9]+'

err() {
  if [ "${GITHUB_ACTIONS:-}" = "true" ]; then
    echo "::error::$1"
  else
    echo "check-commits: $1" >&2
  fi
}

check_subject() {
  local label="$1"
  local subject="$2"
  local failed=0
  if ! [[ "$subject" =~ $PATTERN ]]; then
    err "${label}does not follow Conventional Commits: $subject"
    failed=1
  fi
  if [[ "$subject" =~ $BARE_ISSUE_RE ]] && ! [[ "$subject" =~ $CLOSING_RE ]]; then
    if [ "${GITHUB_EVENT_NAME:-}" = "push" ] && [ "${GITHUB_REF:-}" = "refs/heads/main" ]; then
      return "$failed"
    fi
    err "${label}uses bare (#N) instead of a closing keyword (Closes #N / Fixes #N): $subject"
    failed=1
  fi
  return "$failed"
}

if [ "${1:-}" = "--subject" ]; then
  check_subject "" "${2:-}"
  exit $?
fi

if [ "$#" -eq 0 ]; then
  echo "Usage: $0 --subject <subject> | <git-log-args...>" >&2
  exit 2
fi

FAILED=0
while IFS= read -r line; do
  [ -z "$line" ] && continue
  SHA="${line%% *}"
  SUBJECT="${line#* }"
  if ! check_subject "Commit $SHA " "$SUBJECT"; then
    FAILED=1
  fi
done < <(git log --format="%h %s" "$@")
exit "$FAILED"
