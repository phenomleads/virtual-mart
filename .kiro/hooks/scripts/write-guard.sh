#!/usr/bin/env bash
# PreToolUse hook for file write/delete tools (shell command action, no LLM, no credits).
# Reads ONLY the target path from the hook event, never the file contents
# (an earlier guard that scanned contents blocked ordinary edits and was removed).
set -uo pipefail

event=$(cat)
tool=$(printf '%s' "$event" | jq -r '.tool_name // empty' 2>/dev/null)
path=$(printf '%s' "$event" | jq -r '.tool_input.path // .tool_input.targetFile // .tool_input.destinationPath // empty' 2>/dev/null)

# Hard blocks only, never "ask" (2026-11-09).
block() { echo "Blocked by write-guard: $1" >&2; exit 2; }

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
case "/$rel" in
  /worker-configuration.d.ts) block "generated file: change wrangler.jsonc, then run pnpm run types." ;;
  */routeTree.gen.ts) block "generated file: the router plugin rewrites it on the next vite build." ;;
  /src/shared/area-table.ts) block "generated file: run scripts/geo/build-area-table.py" ;;
esac
case "$(basename "$rel")" in
  .env.example) ;;
  .env|.env.*) block "this file holds secrets; the user edits it. Never write secret values from chat." ;;
esac
exit 0
