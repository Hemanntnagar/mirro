# Release procedure

Use separate Vercel projects and dedicated PostgreSQL databases for preview and production. Configure Node 24, pnpm 12.15.0, BETTER_AUTH_SECRET, DATABASE_URL with verified TLS, EVAL_ENABLED=false and optional server-side model variables from .env.example. Leave HOST, PORT and DB_FILE for local use. Check connection budgets against six connections per instance.

Enable scheduled encrypted backups and point-in-time recovery. Test pg_dump -Fc and pg_restore --exit-on-error into an empty isolated database. Compare counts and sampled board content. Before rollout review the PostgreSQL journal and migrations in drizzle/pg for locking on large tables. See [the migration guide](MIGRATION.md) for credential compatibility. The PostgreSQL adapter initializes schema and indexes under an advisory lock. Local SQLite applies indexes on startup. Apply drizzle/0001_indexes.sql and drizzle/0002_limits.sql in order on existing D1 databases. New D1 instances also need 0000_initial.sql first. Notify owners to reissue older invite links. Verify same-origin requests and forwarded HTTPS URLs with the configured proxy.

After TESTING.md passes, run `vercel deploy` from a linked project with the Vercel CLI. Verify /api/health, /api/ready, login, sync, sharing and restore with disposable preview data. Confirm HTTPS, backup recovery, external rate limits and alert routing. Monitor 5xx rates, slow requests, pool waits and stalled jobs. Obtain release authorization before `vercel deploy --prod`.

Retain a compatible build for rollback. Older binaries cannot read upgraded password hashes or digest sessions. Roll back with the new authentication code retained. Rehearse any data recovery in isolation and reconcile newer edits before switching databases.
