# HTTP API

Prefix routes with /api. Send JSON objects up to 2 MiB and Authorization Bearer credentials for private routes. Errors contain an error string. Shared handler responses include X-Request-Id. Expect 400 for bad input, 401 for expired credentials, 403 for denied access, 409 for duplicate registration, 413 for oversized requests and 429 for throttling.

| Method | Path | Contract |
|---|---|---|
| GET | /health, /ready | Process and database checks |
| POST | /auth/guest, /auth/register, /auth/login | Optional name for guests. Registered accounts use email and password (8–1024 characters on signup). Returns token and user |
| GET, POST | /me (GET), /auth/logout (POST) | Current identity or revoke session |
| GET, POST | /workspaces, /boards | List or create with name. Boards accept workspace and template (retro, journey, demo) |
| POST | /invite/{code} | Join and return effective role |
| GET, POST | /notifications | List or mark read |

Board paths start with /boards/{id}. GET the board with ?initial=1 for a snapshot. PATCH name as owner. POST /share with role, GET /members. GET or POST /presence with client, x, y and color. POST /sync with an edits array of at most 100 entries containing id, patch and optional stable op and clock. GET /sync?since=0 for reset, then use the returned cursor. Repeat until updates are empty.

GET or POST /comments with object, text and optional parent for creation. PATCH /comments/{id} with resolved. GET or POST /versions with optional checkpoint name. POST /versions/{id} to restore. See README for objects, AI polling and role permissions.

## Account lifecycle

For web sessions send X-Mirro-Session with value browser and matching Origin on auth requests. Preserve the cookie and send the returned marker as the Bearer value. Other API clients continue to receive a bearer credential. POST /auth/register with keepGuest set to true and a guest credential to retain ownership. POST /auth/recovery-code with the current password while authenticated to issue a replacement one-time code. POST /auth/recover with code and a new password to consume it, revoke current sessions and reset the password. Sign in again afterwards. New share codes expire after seven days. Untimed links require reissue.

## Fastify synchronization extension

For the migrated client, GET `/api/boards/{board}/sync?since={cursor}&format=yjs` returns a cursor and a base64-encoded Yjs update in `delta` when events are available. Decode it into a board-specific document and read the `edits` map keyed by stamp. Empty polls and snapshot resets keep the existing JSON response. Reset the client replica when replacing the snapshot. Requests without the format parameter keep the original JSON event stream.

The Hocuspocus endpoint at `/api/live` accepts the board ID as the document name and the current session marker or bearer as the provider token. The browser must use the configured public origin. The read-only versions map signals committed changes. Fetch authorized deltas to retrieve the actual edits.
