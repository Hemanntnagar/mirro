#!/usr/bin/env bash
set -euo pipefail
umask 077
d=$(mktemp -d /tmp/mirro-test.XXXXXXXX)
initdb -D "$d/data" -A trust --locale=C -E UTF8 >/dev/null
pg_ctl -D "$d/data" -l "$d/log" -o "-k $d -c listen_addresses='' -p 54382" start
trap 'pg_ctl -D "$d/data" stop' EXIT
unset DATABASE_URL_UNPOOLED
export PGHOST=$d PGPORT=54382 PGDATABASE=postgres MIRRO_TEST_POSTGRES=1 DATABASE_URL="postgresql:///postgres?host=$d&port=54382"
unset BASE_URL PGUSER PGSERVICE
if [[ ${MIRRO_SERVER:-} == apps/api/server.mjs ]]; then export BETTER_AUTH_SECRET=$(openssl rand -hex 32); else unset BETTER_AUTH_SECRET; fi
npm test
if [[ -n ${BETTER_AUTH_SECRET:-} && ${MIRRO_SERVER:-} == apps/api/server.mjs ]]; then node tests/upgrade.mjs; fi
VERCEL_ENV=production EVAL_ENABLED=true OPENAI_API_KEY= node tests/hosting.mjs
(
 PORT=38762 OPENAI_API_KEY='' EVAL_ENABLED=true DB_FILE=:memory: node "${MIRRO_SERVER:-scripts/local.mjs}" >/dev/null &
 pid=$!
 trap 'kill "$pid"' EXIT
 curl --silent --fail --retry 8 --retry-connrefused http://127.0.0.1:38762/api/ready >/dev/null
 kill -0 "$pid"
 LOAD_PORT=38762 node tests/load.mjs
)
pg_dump -Fc > "$d/db.dump"
createdb restored
pg_restore -e -d restored "$d/db.dump"
for db in postgres restored; do
  psql -XAt -v ON_ERROR_STOP=1 -d "$db" -c "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename" |
  while read -r table; do
    printf '%s ' "$table"
    psql -XAt -v ON_ERROR_STOP=1 -d "$db" -c "SELECT row_to_json(t)::text FROM \"$table\" t ORDER BY row_to_json(t)::text COLLATE \"C\"" | shasum -a 256
  done > "$d/$db.sha"
done
diff "$d/postgres.sha" "$d/restored.sha"
wc -l "$d/restored.sha"
