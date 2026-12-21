# Mirro — Collaborative Whiteboard

A dependency-free TypeScript-compatible JavaScript implementation with an original canvas UI, role-based boards, a field-register CRDT, offline queue, persistent SQLite/D1 storage, comments and async facilitator. Node.js 24+.

## Local run

```sh
npm run build
EVAL_ENABLED=true npm start
# http://localhost:3000
npm test
```

Optional server environment: PORT, DB_FILE, OPENAI_API_KEY, OPENAI_MODEL, EVAL_ENABLED.
The hosted Worker uses Cloudflare D1. The schema is in drizzle/0000_initial.sql. Set EVAL_ENABLED=true only for evaluation environments. Set an OpenAI key via your host's secret manager to enable model-backed facilitator; without one, the deterministic local facilitator is explicitly labelled.

## Evaluation API

POST /api/eval/session returns board_id and owner_token, editor_token, commenter_token, viewer_token. Each board is isolated. Send Authorization: Bearer <token> for every board API. POST /api/boards/{board_id}/objects creates an object; GET lists current objects; PATCH /api/boards/{board_id}/objects/{id} changes fields. Open /board/{board_id}?token={token} to select an evaluation identity in a browser. Invite links are generated within Share.

## CRDT / conflicts

Each object property is a separate last-writer-wins register. Updates carry an operation ID and a tuple of logical timestamp, actor and operation ID; the register keeps the maximum tuple. Disjoint field updates converge; overlapping writes converge deterministically. Deletion is a tombstone. The server writes each operation and its register updates in an atomic database batch. The canvas sync API, REST hooks, restore and facilitator all invoke the same function. Clients use incremental polling with a cursor, local persistent queue and full materialized-state fallback if the retained log has compacted. The hosted transport is not WebSocket/Yjs. The local browser queue currently uses localStorage, not Yjs or IndexedDB.

## History and AI

Explicit checkpoints contain serialized object state. The materialized registers are continuously compacted state; the server keeps a bounded event suffix and saves an automatic checkpoint before trimming. Restore is represented as new CRDT operations, never destructive replacement of shared data. AI jobs execute asynchronously; progress and completion are persisted; generated edits are submitted through the CRDT and the initiating user can undo them. The model-free fallback is rule-based rather than a large language model. Comment mentions create notifications. Voice uses browser speech recognition where supported.

## Tradeoffs

The hosted version runs as a combined Worker API/sync/facilitator service, with D1, not independently scaled WebSocket servers or Redis pub/sub. Browser presence and update delivery use polling. Local test validates authorization, conflict merging, history, mention, editable AI output, and a 2,000-object API read. It does not establish production multi-browser latency or measured browser paint performance. Public GitHub publication requires an authenticated GitHub account; no credentials are committed. Tokens in query strings are intended for evaluator convenience only.

