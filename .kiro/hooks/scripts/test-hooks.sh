#!/usr/bin/env bash
# Tests for the hook scripts: feeds each one fake hook events and checks block (exit 2) or allow (exit 0).
# Usage: bash .kiro/hooks/scripts/test-hooks.sh   (exit 0 = all pass). No network, no deploys.
set -uo pipefail
cd "$(dirname "$0")/../../.." || exit 2
fail=0
pass=0

shell_case() { # expected(block|allow) command
  local want=$1 cmd=$2 code
  jq -n --arg c "$cmd" '{hook_event_name: "PreToolUse", tool_name: "execute_bash", tool_input: {command: $c}}' | bash .kiro/hooks/scripts/safety-guard.sh >/dev/null 2>&1
  code=$?
  if { [ "$want" = block ] && [ $code -eq 2 ]; } || { [ "$want" = allow ] && [ $code -eq 0 ]; }; then pass=$((pass + 1)); else
    fail=$((fail + 1)); echo "FAIL safety-guard: expected $want (exit $code): $cmd"; fi
}

write_case() { # expected tool path
  local want=$1 tool=$2 path=$3 code
  jq -n --arg t "$tool" --arg p "$path" '{hook_event_name: "PreToolUse", tool_name: $t, tool_input: {path: $p}}' | bash .kiro/hooks/scripts/write-guard.sh >/dev/null 2>&1
  code=$?
  if { [ "$want" = block ] && [ $code -eq 2 ]; } || { [ "$want" = allow ] && [ $code -eq 0 ]; }; then pass=$((pass + 1)); else
    fail=$((fail + 1)); echo "FAIL write-guard: expected $want (exit $code): $tool $path"; fi
}

# Deletes
shell_case block "rm src/client/api.ts"
shell_case block "cd src && rm -rf dist"
shell_case block "git rm README.md"
shell_case block "find .spike-out -name '*.png' -delete"
shell_case allow "mv old.md .trash/2026-11-09-old.md"
shell_case allow "grep -rn 'rm ' scripts"
# Git
shell_case block "git reset --hard HEAD"
shell_case block "git push --force origin research"
shell_case block "git push origin research"
shell_case block "git commit -m 'x'"
shell_case block "git clean -fd"
shell_case block "git branch -D old"
shell_case block "git checkout -- src/shared/rooms.ts"
shell_case block "git add -A"
shell_case block "git add ."
shell_case block "git add -f .spikes/_power-fixtures/local-site-password"
shell_case block "git add .kiro/settings/mcp.json"
shell_case block "git add .env.local"
shell_case allow "git add src/shared/rooms.ts .kiro/prd/prd01.md"
shell_case allow "git status --short"
shell_case allow "git diff --stat"
shell_case allow "git log --oneline | head -5"
# Formatters
shell_case block "pnpm exec oxfmt"
shell_case block 'pnpm exec oxfmt $F'
shell_case block "pnpm exec oxfmt src"
shell_case block "pnpm exec oxlint --fix"
shell_case allow "pnpm exec oxfmt src/client/api.ts src/shared/rooms.ts"
shell_case allow "pnpm exec oxfmt --check"
shell_case allow "pnpm exec oxlint --deny-warnings src"
shell_case allow "pnpm run lint"
# Secrets
shell_case block "cat .env.local"
shell_case block "head -3 .env"
shell_case block "cat .spikes/_power-fixtures/local-site-password"
shell_case block "printenv"
shell_case block 'echo $CLOUDFLARE_API_TOKEN'
shell_case allow 'SITE_PASSWORD=$(cat .spikes/_power-fixtures/local-site-password) node scripts/e2e/eval.mjs evaluser1 1'
shell_case allow "set -a && . ./.env.local && set +a && node scripts/users.mjs list"
shell_case allow "cat .env.example"
# Scratch files and Node
shell_case block "node x.mjs > /tmp/out.txt"
shell_case block "brew upgrade node"
shell_case allow "node x.mjs > .spike-out/out.txt"
# Ordinary work
shell_case allow "pnpm run verify"
shell_case allow "pnpm exec wrangler deploy"
shell_case allow "SECRETS_STORE_ID=x pnpm exec vite build"

# Write guard (paths only)
write_case block delete_file "src/client/api.ts"
write_case block fs_write ".dev.vars"
write_case block fs_write ".git/config"
write_case block fs_write "../other-project/file.ts"
write_case block fs_write "worker-configuration.d.ts"
write_case block str_replace "src/client/routeTree.gen.ts"
write_case block fs_write "src/shared/area-table.ts"
write_case block str_replace "src/shared/area-table.ts"
write_case allow fs_write "src/client/routes/dashboard.tsx"
write_case allow fs_write ".spike-out/notes.txt"

# Deploy gate: allows non-deploys without running anything.
jq -n '{tool_name: "execute_bash", tool_input: {command: "git status"}}' | bash .kiro/hooks/scripts/deploy-gate.sh pre >/dev/null 2>&1
if [ $? -eq 0 ]; then pass=$((pass + 1)); else fail=$((fail + 1)); echo "FAIL deploy-gate: a non-deploy command was not allowed"; fi

# Deploy gate blocks a deploy when the power checks fail (known-bad fixtures, gitignored).
if [ -d .spikes/_power-fixtures/cost ]; then
  jq -n '{tool_name: "execute_bash", tool_input: {command: "pnpm exec wrangler deploy"}}' | DEPLOY_GATE_SRC=.spikes/_power-fixtures/cost bash .kiro/hooks/scripts/deploy-gate.sh pre >/dev/null 2>&1
  if [ $? -eq 2 ]; then pass=$((pass + 1)); else fail=$((fail + 1)); echo "FAIL deploy-gate: a deploy with cost errors was not blocked"; fi
fi

# Observability MCP: reads only.
obs_case() { # expected code
  local want=$1 code=$2 rc
  jq -n --arg c "$code" '{tool_name: "mcp_observability_execute", tool_input: {code: $c}}' | bash .kiro/hooks/scripts/observability-read-only.sh >/dev/null 2>&1
  rc=$?
  if { [ "$want" = block ] && [ $rc -eq 2 ]; } || { [ "$want" = allow ] && [ $rc -eq 0 ]; }; then pass=$((pass + 1)); else
    fail=$((fail + 1)); echo "FAIL observability-read-only: expected $want (exit $rc): $code"; fi
}
obs_case allow "async () => cloudflare.request({ method: 'POST', path: '/graphql', body: { query } })"
obs_case allow "async () => cloudflare.request({ method: 'POST', path: \`/accounts/\${accountId}/workers/observability/telemetry/query\`, body: q })"
obs_case allow "async () => cloudflare.request({ method: 'GET', path: \`/accounts/\${accountId}/workers/scripts\` })"
obs_case block "async () => cloudflare.request({ method: 'DELETE', path: \`/accounts/\${accountId}/workers/scripts/virtual-mart\` })"
obs_case block "async () => cloudflare.request({ method: 'PUT', path: '/accounts/x/workers/scripts/virtual-mart', body: form })"
obs_case block "async () => cloudflare.request({ method: 'POST', path: '/accounts/x/realtime/kit/app/meetings', body: {} })"

# Standing rules after compaction.
out=$(bash .kiro/hooks/scripts/standing-rules.sh)
if printf '%s' "$out" | grep -q "Never delete" && printf '%s' "$out" | grep -q "Toronto"; then pass=$((pass + 1)); else fail=$((fail + 1)); echo "FAIL standing-rules: output is missing rules"; fi

echo "hook tests: $pass passed, $fail failed"
[ $fail -eq 0 ]
