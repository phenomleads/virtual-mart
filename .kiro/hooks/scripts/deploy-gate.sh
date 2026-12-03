#!/usr/bin/env bash
# Deploy gate (shell command action, no model, no credits). Fires only on `wrangler deploy`.
#   pre  (PreToolUse):  runs the two power checks (cost-guard, vm-voice-a11y) and the type check; a failure
#                       blocks the deploy (exit 2) with the findings. A plain `wrangler deploy` skips the
#                       checks built into `pnpm run deploy`; this closes that gap. About 10 seconds.
#   post (PostToolUse): confirms the live site serves the new build (scripts/check-live.mjs; 2026-11-06 an
#                       older build went live twice) and reminds the agent of the after-deploy cost check.
set -uo pipefail
mode=${1:-pre}
cmd=$(jq -r '.tool_input.command // empty' 2>/dev/null)
printf '%s' "$cmd" | grep -Eq "wrangler[[:space:]]+deploy|run[[:space:]]+deploy" || exit 0
cd "$(git rev-parse --show-toplevel 2>/dev/null || pwd)" || exit 0

if [ "$mode" = pre ]; then
  out=$(node .kiro/powers/cost-guard/skills/cost-check/scripts/check.mjs "${DEPLOY_GATE_SRC:-src}" 2>&1 >/dev/null); cost=$?
  a11y_out=$(node .kiro/powers/vm-voice-a11y/skills/voice-a11y-review/scripts/check.mjs "${DEPLOY_GATE_SRC:-src}" 2>&1 >/dev/null); a11y=$?
  types_out=$(pnpm exec tsc -p tsconfig.app.json --noEmit 2>&1 && pnpm exec tsc -p tsconfig.worker.json --noEmit 2>&1); types=$?
  if [ $cost -ne 0 ] || [ $a11y -ne 0 ] || [ $types -ne 0 ]; then
    {
      echo "Blocked by deploy-gate: fix these before deploying."
      [ $cost -ne 0 ] && echo "cost-guard: $out"
      [ $a11y -ne 0 ] && echo "vm-voice-a11y: $a11y_out"
      [ $types -ne 0 ] && printf 'type check:\n%s\n' "$(printf '%s' "$types_out" | grep -E 'error TS' | head -10)"
    } >&2
    exit 2
  fi
  exit 0
fi

# post
live=$(node scripts/check-live.mjs 2>&1 | tail -1)
echo "deploy-gate: $live"
echo "deploy-gate: after the deploy, run the cost-auditor agent in post-deploy mode (server objects asleep, voice minutes, model usage; PRD01 D37)."
exit 0
