#!/usr/bin/env bash
set -euo pipefail
unset DATABASE_URL
export BASE_URL=http://127.0.0.1:38761
LIVE_PORT=38759 PUBLIC_ORIGIN=$BASE_URL PORT=38760 HOST=127.0.0.1 DB_FILE=:memory: EVAL_ENABLED=true OPENAI_API_KEY='' node apps/api/server.mjs &
api=$!
(cd apps/web && exec node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 38761) &
web=$!
trap 'kill "$api" "$web" 2>/dev/null || true; wait "$api" "$web" || true' EXIT
curl --fail --retry 8 --retry-connrefused "$BASE_URL/api/ready"
kill -0 "$api" "$web"
MIRRO_CANVAS=true node tests/browser.mjs
MIRRO_CANVAS=true node tests/journeys.mjs
