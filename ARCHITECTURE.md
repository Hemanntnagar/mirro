# Runtime boundaries

See [the migration guide](MIGRATION.md) for the Compose architecture. This section describes the original deployment paths.

The browser overlays queued edits on confirmed field registers. Visible tabs poll increments every 650 ms and send presence separately. Hidden tabs can flush writes. Returning to a tab triggers catch-up. The browser caches by account and board.

The shared Fetch handler validates the edit batch before writing. PostgreSQL serializes board event allocation and materializes accepted changes transactionally. SQLite caches prepared statements, commits event and cell writes together and uses a covering index for object lists. PostgreSQL and SQLite return aggregated JSON directly after authorization. D1 splits writes into bounded batches, so storage failures there can still leave partial changes. Operation IDs support retries. See README for cursor compaction and restore semantics.

Local development uses SQLite and worker threads. Vercel uses pooled PostgreSQL and waitUntil. The standalone bundle targets a separately provisioned D1 binding. Model generation has a 30-second deadline, limited context and local fallback. Polling a job older than two minutes marks unfinished work failed. Review changes before resubmitting. No durable worker queue exists.
