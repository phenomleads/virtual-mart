#!/usr/bin/env bash
# Stop hook (shell command, no LLM, no credits unless docs are stale).
# When the agent finishes a turn: if code or spike files changed more recently than anything in .kiro/,
# ask the agent for one more turn to update PRD/ADR/evidence. Never blocks reading or writing.
# Stateless: writes nothing anywhere; only reads git status and file modification times.
set -uo pipefail
cd "$(git rev-parse --show-toplevel 2>/dev/null || pwd)" || exit 0

newest_mtime() { # prints the newest modification time (epoch seconds) of the files given on stdin
  local max=0 t f
  while IFS= read -r f; do
    [ -f "$f" ] || continue
    t=$(stat -f %m "$f" 2>/dev/null || stat -c %Y "$f" 2>/dev/null || echo 0)
    [ "$t" -gt "$max" ] && max=$t
  done
  echo "$max"
}

# Changed or new files outside .kiro (git-visible), plus spike sources (gitignored, so listed directly).
changed=$( { git ls-files -m -o --exclude-standard | grep -v '^\.kiro/'; \
             find .spikes -type f \( -name '*.ts' -o -name '*.tsx' -o -name '*.html' -o -name '*.json' -o -name '*.md' \) \
               -not -path '*/node_modules/*' -not -path '*/results/*' -not -name 'pnpm-lock.yaml' 2>/dev/null; } | sort -u )
[ -z "$changed" ] && exit 0

code_t=$(printf '%s\n' "$changed" | newest_mtime)
docs_t=$(find .kiro -type f -name '*.md' | newest_mtime)
[ "$code_t" -le "$docs_t" ] && exit 0

# No state is kept (user choice). To end the nudge, some .kiro doc must become newer than the code:
# either a real doc update, or one line in the "Docs sync log" of .kiro/evidence/README.md.
files=$(printf '%s\n' "$changed" | head -8 | tr '\n' ' ')
reason="Docs may be out of date: these files changed after the last edit in .kiro/: ${files}. If this turn changed a decision, spike result, contract or plan, update the matching PRD (decisions, question log, checklist), ADR and .kiro/evidence/README.md now. If nothing needs recording, append one dated line to the 'Docs sync log' section of .kiro/evidence/README.md saying why (otherwise this hook fires again)."
jq -n --arg r "$reason" '{decision: "block", reason: $r}'
exit 0
