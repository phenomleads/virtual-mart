#!/usr/bin/env bash
# PreToolUse hook for file write/delete tools (shell command action, no LLM, no credits).
# Reads ONLY the target path from the hook event, never the file contents
# (an earlier guard that scanned contents blocked ordinary edits and was removed).
set -uo pipefail

event=$(cat)
tool=$(printf '%s' "$event" | jq -r '.tool_name // empty' 2>/dev/null)
path=$(printf '%s' "$event" | jq -r '.tool_input.path // .tool_input.targetFile // .tool_input.destinationPath // empty' 2>/dev/null)

block() { echo "Blocked by write-guard: $1" >&2; exit 2; }
ask() { jq -n --arg r "$1" '{hookSpecificOutput: {permissionDecision: "ask", permissionDecisionReason: $r}}'; exit 0; }

if [ "$tool" = "delete_file" ]; then
  block "never delete files. Move them to .trash/<date>-<name> after the user approves the exact list."
fi
[ -z "$path" ] && exit 0

root=$(git rev-parse --show-toplevel 2>/dev/null || pwd)
# Normalise ".." and "." so "root/../other" cannot pass the inside-project check.
abs=$(python3 -c 'import os,sys; p=sys.argv[2]; print(os.path.normpath(p if os.path.isabs(p) else os.path.join(sys.argv[1], p)))' "$root" "$path")
rel="${abs#"$root"/}"

case "$abs" in
  "$root"/*) ;;
  *) block "writes outside the project folder are not allowed ($path)." ;;
esac
case "/$rel" in
  */.dev.vars|*/.dev.vars.*) block ".dev.vars makes the platform ignore every .env file. Use .env.local." ;;
  /.git/*) block "never write inside .git/." ;;
esac
case "$(basename "$rel")" in
  .env.example) ;;
  .env|.env.*) ask "This file holds secrets. Never write secret values from chat; the user fills them in." ;;
esac
exit 0
