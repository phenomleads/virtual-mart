#!/usr/bin/env bash
# SessionStart hook (shell command action, no LLM, no credits). Stdout is added to the agent's context.
# Prints where the project stands so a new session does not start blind. Read-only.
set -uo pipefail
cd "$(git rev-parse --show-toplevel 2>/dev/null || pwd)" || exit 0

branch=$(git branch --show-current 2>/dev/null)
changed=$(git status --porcelain 2>/dev/null | wc -l | tr -d ' ')
echo "Virtual Mart session context (from .kiro/hooks/scripts/session-start.sh):"
echo "- Branch: ${branch:-unknown}; uncommitted paths: ${changed}. Commit only when the user asks."

for f in .kiro/specs/*/tasks.md; do
  [ -f "$f" ] || continue
  total=$(grep -Ec '^[[:space:]]*- \[[ x-]\]' "$f")
  done_n=$(grep -Ec '^[[:space:]]*- \[x\]' "$f")
  # First open subtask (indented line); fall back to the first open top-level task.
  next=$( { grep -Em1 '^[[:space:]]+- \[ \]' "$f" || grep -Em1 '^- \[ \]' "$f"; } | sed -E 's/^[[:space:]]*- \[ \][*]?[[:space:]]*//' | cut -c1-140)
  echo "- Spec $(basename "$(dirname "$f")"): ${done_n}/${total} tasks done. Next: ${next:-none}"
done

# Compare midnight to midnight so the time of day does not shift the count.
today=$(date -j -f "%Y-%m-%d %H:%M:%S" "$(date +%Y-%m-%d) 00:00:00" +%s 2>/dev/null || date -d "$(date +%Y-%m-%d)" +%s)
for d in "2026-11-08 phase 1+2" "2026-11-15 phase 3" "2026-11-25 everything done" "2026-12-04 Devpost deadline 14:00 PT"; do
  day=${d%% *}; label=${d#* }
  t=$(date -j -f "%Y-%m-%d %H:%M:%S" "$day 00:00:00" +%s 2>/dev/null || date -d "$day" +%s 2>/dev/null) || continue
  echo "- ${label}: ${day} ($(( (t - today) / 86400 )) days left)"
done
exit 0
