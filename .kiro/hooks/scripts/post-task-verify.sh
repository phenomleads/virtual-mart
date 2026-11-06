#!/usr/bin/env bash
# PostTaskExec hook (shell command action, no LLM, no credits).
# After each spec task: typecheck and run the tests once (no watch mode).
# On failure, exit 1: stderr goes to the agent so it sees what broke. Runs once per task, no retry loop.
set -uo pipefail
cd "$(git rev-parse --show-toplevel 2>/dev/null || pwd)" || exit 0
[ -f package.json ] || exit 0

out=$(mise exec node@24 -- pnpm run -s verify 2>&1)
status=$?
if [ $status -ne 0 ]; then
  printf 'post-task-verify: typecheck or tests failed (exit %s). Last lines:\n%s\n' "$status" "$(printf '%s\n' "$out" | tail -40)" >&2
  exit 1
fi
exit 0
