#!/usr/bin/env bash
set -euo pipefail
export COMPOSE_PROJECT_NAME=mirrotest$(openssl rand -hex 5)
export POSTGRES_PASSWORD=$(openssl rand -hex 20)
export BETTER_AUTH_SECRET=$(openssl rand -hex 32)
export GRAFANA_PASSWORD=$(openssl rand -hex 20)
export MIRRO_COMPOSE_EVAL=true OPENAI_API_KEY=''
export BASE_URL=http://127.0.0.1:38761 MIRRO_CANVAS=true
compose() { docker compose --env-file /dev/null "$@"; }
compose config --quiet
trap 'compose down -v; docker image rm "$COMPOSE_PROJECT_NAME-app:local" >/dev/null 2>&1 || true' EXIT
compose build api
compose up -d --no-build --wait
curl -fsS --retry 8 --retry-connrefused "$BASE_URL/api/ready"
curl -fsS --retry 8 --retry-connrefused http://127.0.0.1:38763/api/health
node --test tests/api.test.mjs
node tests/browser.mjs
node tests/journeys.mjs
compose run --rm load
curl -fsS -u "admin:$GRAFANA_PASSWORD" http://127.0.0.1:38763/api/dashboards/uid/mirro-api >/dev/null
compose exec -T api node -e 'fetch("http://prometheus:9090/api/v1/query?query=mirro_http_seconds_count").then(r=>r.json()).then(j=>{if(!j.data.result.length)throw Error("No samples")})'
