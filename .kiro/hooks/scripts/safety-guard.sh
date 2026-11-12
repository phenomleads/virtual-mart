#!/usr/bin/env bash
# Safety guard: PreToolUse hook for shell commands (shell command action, no model, no credits).
# Hard blocks only, never "ask" (2026-11-09: confirmation prompts on routine commands cost more than they
# protect). Reads ONLY the command text from the hook event, never file contents.
#   exit 2 + stderr -> blocked; the reason goes to the agent
#   exit 0          -> allowed
# Every rule below comes from something that went wrong, or nearly did, in this project.
set -uo pipefail

cmd=$(jq -r '.tool_input.command // empty' 2>/dev/null)
[ -z "$cmd" ] && exit 0

block() { echo "Blocked by safety-guard: $1" >&2; exit 2; }
has() { printf '%s' "$cmd" | grep -Eq -- "$1"; }

# Start of a command: start of text, or after ; & | ( or whitespace.
s='(^|[;&|(]|[[:space:]])'

# 1. Never delete (user rule): move to .trash/<date>-<name> after the user approves the exact list.
has "${s}(rm|rmdir|unlink|shred)[[:space:]]" && block "never delete files. Move them to .trash/<date>-<name> after the user approves the exact list."
has "${s}git[[:space:]]+rm[[:space:]]" && block "git rm deletes files. Move them to .trash/ after the user approves."
has "${s}find[[:space:]][^;&|]*[[:space:]]-delete" && block "find -delete deletes files. Move them to .trash/ after the user approves."

# 2. Destructive git, and git actions the user does themselves (commit, push).
has "git[[:space:]]+reset[[:space:]][^;&|]*--hard" && block "git reset --hard discards work."
has "git[[:space:]]+clean[[:space:]][^;&|]*-[a-zA-Z]*f" && block "git clean -f deletes untracked files."
has "git[[:space:]]+branch[[:space:]][^;&|]*-D" && block "deleting branches needs the user's approval."
has "git[[:space:]]+(checkout|restore)([[:space:]][^;&|]*)?[[:space:]](--|\.)([[:space:]]|$)" && block "this throws away uncommitted changes. Ask the user first."
has "--no-verify" && block "skipping git hooks is not allowed."
has "${s}git[[:space:]]+commit([[:space:]]|$)" && block "the user commits. Leave the changes in the working tree and give the user the exact git command."
has "${s}git[[:space:]]+push([[:space:]]|$)" && block "the user pushes. Give the user the exact git command."

# 3. Staging: specific paths only. .spikes/ holds the test site password; mcp.json holds local paths.
has "git[[:space:]]+add([[:space:]]+[^;&|]*)?[[:space:]](-A|--all|-u|\.)([[:space:]]|$|[;&|])" && block "stage specific paths only (no git add -A, -u or .)."
has "git[[:space:]]+add[[:space:]][^;&|]*(\.spikes|\.spike-out|\.env|\.kiro/settings/mcp\.json)" && block ".spikes/, .spike-out/, .env files and .kiro/settings/mcp.json are never committed."

# 4. Formatters and fixers only with explicit file paths (2025-10-25: an empty \$F reformatted 271 files).
fixer=$(printf '%s' "$cmd" | grep -Eo "(oxfmt|prettier|oxlint[^;&|]*--fix|eslint[^;&|]*--fix)[^;&|]*" | head -1)
if [ -n "$fixer" ]; then
  # oxfmt --check / prettier --check without --write change nothing.
  if printf '%s' "$fixer" | grep -Eq -- "--check([[:space:]]|$)" && ! printf '%s' "$fixer" | grep -Eq -- "--fix|--write"; then
    :
  else
    paths=$(printf '%s' "$fixer" | tr ' ' '\n' | sed 1d | grep -Ev '^-' | grep -v '^$' || true)
    [ -z "$paths" ] && block "formatters and --fix need explicit file paths in the same command."
    printf '%s\n' "$paths" | grep -Eq '\$|\*|^\.$|/$' && block "formatters and --fix need literal file paths (no variables, globs, '.' or folders)."
    printf '%s\n' "$paths" | grep -Evq '\.(ts|tsx|js|mjs|cjs|css|json|jsonc|md)$' && block "formatters and --fix take file paths only, not folders."
  fi
fi

# 5. Never print secrets. Reading a secret into a variable, as in SITE_PASSWORD=\$(cat file), is allowed.
shown=$(printf '%s' "$cmd" | sed -E 's/\$\([^)]*\)//g')
printf '%s' "$shown" | grep -Eq "${s}(cat|head|tail|less|more|bat|strings|xxd|od)[[:space:]][^;&|]*(\.env([^.a-z]|$)|\.env\.[a-z]+|\.dev\.vars|local-site-password)" && \
  ! printf '%s' "$shown" | grep -Eq "\.env\.example" && block "this would print secret values. Load them with: set -a && . ./.env.local && set +a"
printf '%s' "$shown" | grep -Eq "${s}(printenv|env)[[:space:]]*($|[;&|])" && block "this would print every environment variable, including secrets."
printf '%s' "$shown" | grep -Eq "${s}(echo|printf)[[:space:]][^;&|]*\\\$\{?[A-Z_]*(TOKEN|SECRET|PASSWORD|API_KEY|SESSION_KEY)" && block "this would print a secret value."
printf '%s' "$shown" | grep -Eq "wrangler[[:space:]]+secret[[:space:]]+(get|list)|secrets-store[[:space:]][^;&|]*get" && block "this would print a secret value."

# 6. Scratch files inside the project (user rule), never in /tmp.
has "(>|tee[[:space:]]+(-a[[:space:]]+)?)[[:space:]]*/tmp/|${s}mktemp([[:space:]]|$)" && block "keep scratch files inside the project (for example .spike-out/), not /tmp."

# 7. Do not touch the system Node 24 install (user rule).
has "${s}(brew|n|nvm|volta)[[:space:]]+(install|uninstall|upgrade|use)[[:space:]][^;&|]*node|npm[[:space:]]+(install|i)[[:space:]]+-g[[:space:]]" && block "do not change the system Node install or global packages."

exit 0
