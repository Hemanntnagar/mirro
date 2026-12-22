#!/usr/bin/env bash
set -eu
export MIRRO_SERVER=apps/api/server.mjs OPENAI_API_KEY=''
unset DATABASE_URL BASE_URL
dir=$(mktemp -d)
redis-server --dir "$dir" --bind 127.0.0.1 --port 38637 --save '' > "$dir/log" &
redis=$!
trap 'if [[ -n ${worker:-} ]]; then kill "$worker" || true; wait "$worker" || true; fi; kill "$redis" || true; wait "$redis" || true' EXIT
sleep 1
kill -0 "$redis"
export REDIS_URL=redis://127.0.0.1:38637
node --test --test-force-exit tests/replica.mjs
node apps/api/worker.mjs &
worker=$!
if [[ ${1:-} == web ]]; then bash tests/web.sh; else npm test; fi
kill -0 "$worker"
