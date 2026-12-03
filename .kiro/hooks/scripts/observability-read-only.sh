#!/usr/bin/env bash
# PreToolUse hook for the observability MCP's code tool (shell command, no model, no credits).
# The MCP runs JavaScript that calls the account API, and one token can be broader than intended. This hook
# allows only reads: GET requests, and POST to the two read-only query endpoints (GraphQL analytics, the
# Workers logs query). Anything else (PUT, PATCH, DELETE, POST elsewhere) is blocked before it runs.
set -uo pipefail
code=$(jq -r '.tool_input.code // empty' 2>/dev/null)
[ -z "$code" ] && exit 0
block() { echo "Blocked by observability-read-only: $1" >&2; exit 2; }

printf '%s' "$code" | grep -Eqi "method[\"']?[[:space:]]*:[[:space:]]*[\"'](PUT|PATCH|DELETE)[\"']" && block "only reads are allowed (GET, or POST to /graphql or the logs query)."
if printf '%s' "$code" | grep -Eqi "method[\"']?[[:space:]]*:[[:space:]]*[\"']POST[\"']"; then
  # Every path in the code must be one of the read-only query endpoints.
  others=$(printf '%s' "$code" | grep -Eo "path[\"']?[[:space:]]*:[[:space:]]*[\`\"'][^\`\"']*" | grep -Ev "/graphql|/workers/observability/telemetry/(query|keys|values)" || true)
  [ -n "$others" ] && block "POST is allowed only to /graphql and the logs query (found: $(printf '%s' "$others" | head -1))."
fi
exit 0
