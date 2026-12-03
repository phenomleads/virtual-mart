#!/usr/bin/env bash
# PreToolUse hook for shell tools (shell command action, no LLM, no credits).
# Reads ONLY the command text from the hook event (never file contents).
#   exit 2 + stderr  -> command blocked, reason goes to the agent
#   exit 0 + JSON    -> user is asked to confirm (permissionDecision "ask")
#   exit 0, no output -> allowed
set -uo pipefail

cmd=$(jq -r '.tool_input.command // empty' 2>/dev/null)
[ -z "$cmd" ] && exit 0

block() { echo "Blocked by shell-guard: $1" >&2; exit 2; }
ask() { jq -n --arg r "$1" '{hookSpecificOutput: {permissionDecision: "ask", permissionDecisionReason: $r}}'; exit 0; }

# Word boundary at command start: start of string or after ; & | ( or whitespace.
s='(^|[;&|(]|[[:space:]])'

# Deletion: project rule is "move to .trash/ after the user approves", never delete.
echo "$cmd" | grep -Eq "${s}(rm|rmdir|unlink)[[:space:]]" && block "never delete files. Move them to .trash/<date>-<name> after the user approves the exact list."
echo "$cmd" | grep -Eq "${s}git[[:space:]]+rm[[:space:]]" && block "git rm deletes files. Ask the user first."
# Destructive git.
echo "$cmd" | grep -Eq "git[[:space:]]+reset[[:space:]].*--hard" && block "git reset --hard discards work."
echo "$cmd" | grep -Eq "git[[:space:]]+push([[:space:]].*)?[[:space:]](--force[^[:space:]]*|-f)([[:space:]]|$)" && block "force push is not allowed."
echo "$cmd" | grep -Eq "git[[:space:]]+clean[[:space:]].*-[a-zA-Z]*f" && block "git clean -f deletes untracked files."
echo "$cmd" | grep -Eq "git[[:space:]]+branch[[:space:]].*-D" && block "deleting branches needs the user's approval."
echo "$cmd" | grep -Eq -- "--no-verify" && block "skipping git hooks is not allowed."
# Staging: specific paths only, never spikes.
# Only the arguments of `git add` itself count, up to the next ; & or | (a later `grep -c .` is not staging).
echo "$cmd" | grep -Eq "git[[:space:]]+add([[:space:]]+[^;&|]*)?[[:space:]](-A|--all|\.)([[:space:]]|$|[;&|])" && block "stage specific paths only (no git add -A or git add .)."
echo "$cmd" | grep -Eq "git[[:space:]]+add[[:space:]][^;&|]*\.spikes" && block ".spikes/ is local only and never committed."
# Scratch files outside the project.
echo "$cmd" | grep -Eq "(>|tee[[:space:]]+(-a[[:space:]]+)?)[[:space:]]*/tmp/|${s}mktemp([[:space:]]|$)" && block "keep scratch files inside the project (for example .spike-out/), not /tmp."

# Needs the user's confirmation.
echo "$cmd" | grep -Eq "git[[:space:]]+commit" && ask "Commit only when the user asked for it. Staged files must not include .spikes/."
echo "$cmd" | grep -Eq "wrangler[[:space:]]+(deploy|delete|secret|d1[[:space:]]+(execute|migrations[[:space:]]+apply).*--remote)|run[[:space:]]+deploy" && \
  ask "Remote change. Before deploy: run the cost-auditor checks. After deploy (D37): read object duration in analytics and record it in .kiro/evidence."

exit 0
