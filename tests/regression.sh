#!/usr/bin/env bash
set -euo pipefail
export PORT=38761 HOST=127.0.0.1 DB_FILE=:memory: EVAL_ENABLED=true OPENAI_API_KEY=''
export BASE_URL=http://127.0.0.1:$PORT
node "${1:-scripts/local.mjs}" &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT
curl --fail --silent --show-error --retry 10 --retry-connrefused "$BASE_URL/api/ready"
kill -0 "$pid"
node tests/browser.mjs
node tests/journeys.mjs
node tests/load.mjs
