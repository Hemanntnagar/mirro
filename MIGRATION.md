# Running the migrated stack

The Compose environment runs alongside the original SQLite, Vercel and D1 entry points. It starts with its own empty PostgreSQL database. It does not import data from another deployment.

Use Node 24, pnpm 12.15.0, Docker Compose and Chrome. Run these commands from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm check:workspace
pnpm test:stack
```

The integration script creates a distinct Compose project and disposes of its temporary volumes on exit. It needs free loopback ports 38761 and 38763. It enables evaluation accounts and disables paid model requests for that run.

## Persistent local development

Set POSTGRES_PASSWORD, BETTER_AUTH_SECRET and GRAFANA_PASSWORD in a private .env file. Generate each value separately with `openssl rand -hex 32`. Keep these values stable across restarts. Only set OPENAI_API_KEY when you want the worker to call the provider.

```sh
docker compose build api
docker compose up -d --no-build --wait
```

Open [Mirro](http://127.0.0.1:38761) or the [Grafana API dashboard](http://127.0.0.1:38763/d/mirro-api). Use the exact Mirro origin shown here for cookie and WebSocket checks. Grafana uses admin and GRAFANA_PASSWORD. Stop with `docker compose down` to retain board data and Redis queues.

## Runtime boundaries

- Next.js renders the editor header, toolbars, selection and zoom controls, facilitator, account dialogs, board switcher, sharing, comments, history and export dialogs as TypeScript React components. They use the shared Button component and Zustand for tool availability and view state. The React app bundles the shared editor commands and interaction logic. Konva paints visible shapes. Editable labels and keyboard targets remain accessible DOM elements. SVG handles connector hit targets and export.
- Fastify and Vercel use the same Drizzle PostgreSQL repository. Named queries cover access checks, boards, comments, history, presence, quotas and jobs. Drizzle transactions preserve board locking, idempotent writes and repeatable-read snapshots. PostgreSQL-specific aggregation and bulk writes use parameterized Drizzle SQL. The SQLite and D1 adapters use separate native statements for the same operations.
- Better Auth uses its Drizzle adapter for PostgreSQL sessions and credential lookup. The credential provider hashes new passwords and verifies migrated passwords. Successful verification of an older password upgrades the account in place. Recovery consumes one code, changes the credential and revokes sessions in one transaction. A password revision in the membership record links concurrent verification to the current credential. Guest upgrades retain the same account ID.
- The client stores unacknowledged operation IDs in a Yjs map backed by y-indexeddb. The localStorage cache remains available for compatibility. The board must be opened online to check permissions. Replaying the same operation ID is safe.
- Hocuspocus authenticates the board subscription with the same session and grant checks. Redis distributes Yjs revision changes and caches small encoded event ranges for 30 seconds after authorization. Notifications contain no board text. Clients merge authorized Yjs updates over HTTP and materialize each field using the legacy stamp order. Snapshot resets bound the log and preserve tombstones. Connected idle clients poll about every 4.5 seconds as a fallback. Disconnected clients and clients with pending writes retry every 650 ms.
- BullMQ sends generation requests to the worker. Only the worker needs the model key. The API process still validates and commits results. Losing that process during generation can require resubmission after checking the board.
- Only Nginx and Grafana publish loopback ports. The internal Fastify metrics endpoint feeds Prometheus. The Compose configuration is for local use. External hosting needs TLS and a matching PUBLIC_ORIGIN. Set TRUST_PROXY=1 only behind a single trusted proxy that replaces forwarded client addresses.

## Verification and rollback

Run `npm test`, `npm run build && npm run test:d1` and `bash tests/regression.sh` for the original runtime. Use `MIRRO_SERVER=apps/api/server.mjs npm run test:postgres` to exercise migrations and backup restoration on a disposable local PostgreSQL cluster. Run `npm run build:web && bash tests/redis.sh web` for local Next.js, Fastify, Redis and worker tests without Docker.

### Existing PostgreSQL databases

Install all workspace dependencies with pnpm. Set the same BETTER_AUTH_SECRET on every server using the database before accepting registrations or migrating passwords. Compose requires this setting. A database with migrated credentials refuses startup without it. The original PostgreSQL compatibility mode without the secret is intended only for databases that have not migrated.

On first connection Drizzle applies the journal in `drizzle/pg` under a PostgreSQL advisory lock. The baseline uses existing tables if present. The second migration adds the Better Auth tables and links sessions to the original revocation mechanism. The database role must be able to create the Drizzle migration schema and apply these changes. Review the migrations on a restored copy before production rollout.

Back up the database and test representative board grants, login, guest upgrade and recovery before switching traffic. Retain the migrated authentication service and secret if rolling back the UI. Older password verification code cannot read the new credentials. A full rollback requires a compatible server or a database restore with reconciliation of changes made since backup. Let pending edits and AI jobs finish first. The standalone client cannot recover an edit stored only in IndexedDB.

## Delivery

A manually dispatched GitHub Actions run packages an image, its checksum and the Compose configuration after verification. The artifact targets the runner architecture. To use it on a compatible host, verify with `sha256sum -c mirro-image.sha256`, run `docker load -i mirro-image.tar.gz` and tag the loaded image as `mirro-app:local`. Set COMPOSE_PROJECT_NAME=mirro and the three credentials above, then use `docker compose up -d --no-build --wait`. No workflow changes a live deployment.
