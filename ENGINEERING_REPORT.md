# Mirro release review

**Hold public rollout.** The measured SQLite regression is resolved. Local application checks passed. No deployment, live provider requests, production data access or hosted configuration changes were made.

## Performance

Node 24.22.1, local loopback. The original report recorded SQLite object-list time rising from 13 to 17 ms and seed plus read rising from 374 to 545 ms. The latest uninstrumented SQLite integration run measured **7 ms and 91 ms** respectively. The subsequent coverage run with extra checks measured 7 ms and 105 ms. Single runs vary, so the table uses a separate repeatable workload.

| Operation | SQLite before, median / p95 | SQLite after, median / p95 | PostgreSQL after, median / p95 |
|---|---:|---:|---:|
| Seed 2,000 objects | 229.69 / 251.76 ms | 69.28 / 93.59 ms | 168.96 / 172.44 ms |
| Read and decode object list | 9.39 / 10.78 ms | 6.39 / 7.88 ms | 13.39 / 19.59 ms |
| Incremental poll, ten clients | 2.24 / 3.66 ms | 1.94 / 2.73 ms | 1.96 / 3.97 ms |

The same local HTTP workload used one warm-up board and five measured boards per adapter, 40 sequential writes of 50 edits per board, 50 total list reads and 2,500 empty incremental polls. Seed p95 is the maximum of five observations. SQLite median seed time fell 70% and list time fell 32%. There is no matched PostgreSQL baseline. The separate integration test drove ten concurrent writers. These short runs do not establish sustained production throughput or memory limits.

SQLite now prepares statements once and commits accepted events and fields in one transaction. A covering index helps list reads at a storage cost. Both SQL adapters aggregate object JSON and avoid parsing and encoding each object again on GET. The D1 fallback retains bounded batches.

## Verification

| Check | Observed result |
|---|---|
| Installation and build | Clean offline npm ci and npm ls --all passed. npm blocked the workerd postinstall script. The D1 emulator ran successfully. Prettier, non-strict JS type checking, build and bundle syntax passed. |
| API and facilitator | Four tests passed on SQLite and PostgreSQL. The API integration test passed separately through the built worker on Miniflare D1. Includes role checks, guest upgrade, code reuse rejection, session revocation, concurrent editing, checkpoint compaction and stale-reader reset. |
| Coverage | 92.80% lines, 80.81% branches, 96.59% functions across core.js and ai.js. Core alone reached 90.73% lines. Excludes browser, adapters and hosting. |
| PostgreSQL backup | A fresh dump was restored into a second database. SHA-256 checksums of sorted JSON rows matched across all 15 public tables. Sequence state, production recovery times and scheduled backups remain unverified. |
| Hosting entry | Local Vercel handler passed health, readiness, production evaluation lockout and Secure cookie assertions using a synthetic HTTPS request. |
| Chrome collaboration | Six isolated contexts converged through offline changes, summary, undo and redo. A 2,000-object board loaded in 203 ms against the 2,000 ms test threshold. |
| Chrome journeys | Guest ownership survived registration, logout, code reset and login. Keyboard creation and editing, modal focus return, emulated 390px touch placement, SVG content, PNG signature and print-view text passed. Chrome produced a PDF from a separate copy of the print markup. Native print dialog behavior remains unverified. |
| Accessibility and web metrics | Darkened save status after axe flagged contrast. Final axe checks found zero violations under selected WCAG A/AA tags on the board and account dialog. Final local sample before axe measured LCP 112 ms, INP 88 ms and CLS 0.00012. These are single lab observations, without field percentiles or accessibility certification. |

## Release gates

- **Identity and privacy.** New browser sessions use HttpOnly cookies plus a public marker. API bearer support remains. Guest registration preserves boards. Password-confirmed, one-time recovery works without email delivery. Sign-out clears synchronized caches. Shared SQL quotas replace instance counters. New invitations expire in seven days. **Reissue existing untimed links** before rollout. Legacy guest credentials, offline data, account deletion, content retention and recovery without a saved code need an agreed migration and support policy.
- **Operations.** Interrupted jobs are marked failed when polled after two minutes. Automatic replay could duplicate edits or model charges. Durable job recovery and idempotent execution remain open. D1 can partially commit across separate batches. Exercise sustained mixed traffic and resource monitoring before setting capacity limits.
- **Independent and hosted checks.** No independent security assessment, dependency vulnerability scan or penetration test was performed. Lockfile installation verifies dependency resolution only. Hosted CI, real TLS and proxy behavior, trusted client addresses, hosted D1 limits, automated backups and alarm delivery remain unverified. Provider tests used controlled responses and local fallback. Live model quality, usage and cost require an approved environment. Manual screen-reader, physical touch device and native printing checks remain.
- **Release decision.** Keep public rollout on hold pending these gates. Do not treat local handler tests as evidence of hosted behavior.

## Engineering assessment

Judgment scores out of 100 reflect the evidence above. They are separate from measured coverage.

| Category | Score | Main limitation |
|---|---:|---|
| Security | 72 | Legacy sessions and independent review |
| Functionality | 89 | Live model and native printing |
| Performance | 85 | Short local workload |
| Reliability | 81 | Worker interruption and D1 partial writes |
| Scalability | 73 | No sustained multi-replica test |
| UI/UX | 82 | Limited physical device testing |
| Accessibility | 74 | Two automated states and no screen-reader assessment |
| Code quality | 79 | Large modules and non-strict types |
| Testing | 88 | Hosted and device coverage gaps |
| Maintainability | 78 | Runtime migrations and bundle rewriting |
| Deployment readiness | 67 | Hosted and operational gates remain |

## Files and reproduction

Follow-up implementation changed src/core.js, src/postgres.js, scripts/local.mjs, scripts/build.mjs, public/app.js and public/styles.css. Added drizzle/0002_limits.sql. Updated tests/api.test.mjs, package.json, package-lock.json and .github/workflows/checks.yml. Added tests/load.mjs, tests/d1.mjs, tests/postgres.sh, tests/hosting.mjs and tests/journeys.mjs. Regenerated dist/server/index.js. Updated README, architecture, security, API, deployment, testing, changelog and this report.

Run npm ci, npm run build and npm start for local use. See [TESTING.md](TESTING.md) for exact test commands and [DEPLOYMENT.md](DEPLOYMENT.md) for migration order, preview, rollback and authorized release procedures.
