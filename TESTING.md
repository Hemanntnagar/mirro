# Verification

Run `pnpm install --frozen-lockfile`, `npm run check:workspace`, npm run lint, npm run typecheck, npm run build, npm test and npm run coverage on Node 24. Lint checks formatting. TypeScript checks application JavaScript with non-strict inference. Coverage measures loaded src modules in the SQLite test run. Provider responses in unit tests use a test transport. No paid API call is needed.

For PostgreSQL use an empty disposable database only. Unset BASE_URL. Run `MIRRO_TEST_POSTGRES=1 DATABASE_URL="$TEST_DATABASE_URL" npm test`. The test initializes tables and writes fixtures. Never point at production.

For Chrome run `DB_FILE=:memory: EVAL_ENABLED=true PORT=38761 OPENAI_API_KEY='' npm start` then `npm run browser` separately. The suite checks six contexts, reconnect, board convergence, undo and redo, a two-second large-board threshold and a narrow viewport. Verify touch interactions, focus order, assistive technologies and exports manually before release.

## Extended release checks

- Run `npm run build && npm run test:d1` to initialize an ephemeral Miniflare database and run the API suite through the generated bundle.
- Run `npm run test:postgres` as a non-root user with local PostgreSQL tools and shasum available. It creates a private Unix-socket cluster, runs the API and Vercel handler locally, benchmarks on port 38762, dumps to a second database and compares sorted row checksums. Temporary test artifacts remain in a private /tmp directory.
- With the disposable Chrome server above on port 38761, run `npm run benchmark`, `npm run browser` and `npm run journeys` sequentially. The benchmark uses one warm-up and five measured boards. Restart the disposable server before repeating to avoid cumulative quotas. Journeys uses Chrome touch emulation, keyboard events, downloads, a separate PDF render of the print markup, Web Vitals and axe. The web metrics sample precedes the accessibility scans.


## Migrated application

- `MIRRO_SERVER=apps/api/server.mjs npm run test:postgres` creates an isolated cluster and a temporary Better Auth secret. The upgrade test verifies unchanged credentials after a failed login, preservation of board ownership, single-use recovery during simultaneous resets and revocation of both session formats.
- `npm run test:stack` runs the API and Chrome suites against Nginx, Next.js, Fastify, Redis and PostgreSQL. It checks the React tool state, form reopening, invite roles, checkpoints, thread resolution, offline reload, exports, account recovery, k6 thresholds and monitoring.
