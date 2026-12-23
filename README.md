# Mirro

See the [migration guide](MIGRATION.md) for the Next.js, Fastify and PostgreSQL stack, integration tests and rollback. The development instructions below cover the original runtime.

[Open the live board](https://mirro-whiteboard.vercel.app) · [Source](https://github.com/Hemanntnagar/mirro)

Open the app to get a guest workspace. Use the avatar to register and retain your guest boards, or sign in to another account. After registration, open Account and create a one-time recovery code. Save it privately. Click the Mirro logo to switch boards or create a workspace. Share creates a role-specific link valid for seven days. Open it in another browser profile to simulate another person.

## Sprint 24 Retro

New guests start with twelve editable stickies. Existing boards stay intact. Use **Boards → Sprint 24 Retro** in the new board template list to create another copy. Drag on empty canvas to select several notes, Shift-drag to extend the selection, then choose **Cluster stickies**. Click the five-minute personal timer to start or pause and right-click to reset. The toolbar’s **More tools** menu keeps history and notifications available on phones.

Sticky notes use the bundled Latin subset of Kalam under the [SIL Open Font License](KALAM-LICENSE.txt). SVG, PNG and print use a portable sans-serif font with wrapped labels.

## Walkthrough

Open **? → Board guide & shortcuts** for guidance based on your role. After **Critique design**, choose **View thread** to jump to a reviewed shape and reply. Canvas undo leaves discussion threads intact.

1. Create a retrospective board. Press N and click to place a sticky note. Double-click to edit. Shift-click several notes and select **Cluster stickies**. Use Alt-drag to pan, Ctrl or Cmd plus the wheel to zoom and the zoom percentage to fit.
2. Invite an editor, commenter and viewer. Edit different fields of the same note. Turn one client's network off with the tab open, move a note, then reconnect. The other client should receive the move.
3. Click the comment tool and choose a note. Mention another board member using @ followed by their display name. The recipient can open the bell to read notifications.
4. Save a checkpoint in version history. Ask the facilitator to draw the architecture of a URL shortener, or try **Client → Queue → Worker → Database**. Move a component to see the connector follow. Undo and redo from the requesting account. Summarize the board to create an editable action list.
5. Restore the checkpoint. The server saves a second checkpoint before restoring. Export via SVG, PNG or the browser print dialog for PDF. Microphone input requires a browser with speech recognition and microphone permission.

## Development

Use Node 24 and Chrome. SQLite is built into Node. No cloud database is needed locally.

```sh
pnpm install --frozen-lockfile
npm run build
npm test
EVAL_ENABLED=true npm start
```

Visit http://localhost:3000. PORT and DB_FILE override the port and SQLite file. To run the browser suite in another terminal, point BASE_URL at the running app.

```sh
BASE_URL=http://localhost:3000 node tests/browser.mjs
```

The API suite starts an in-memory instance unless BASE_URL is set. Both suites create test accounts and boards. Use an evaluation environment. The browser suite opens ten isolated Chrome contexts, checks presence, reconnect, summary undo/redo, then times navigation to a seeded 2,000-object board through two animation frames. It checks visible nodes and the total count. This is a single load measurement, not a percentile or frame-rate benchmark.

## Evaluation API

Enable EVAL_ENABLED=true only in isolated development or preview environments. POST /api/eval/session returns board_id, owner_token, editor_token, commenter_token and viewer_token. Send Authorization: Bearer &lt;token&gt; on subsequent requests. Open /board/{board_id}?token={token} in an isolated profile for the corresponding browser identity. The app removes the token from the address bar after loading. Use share links for ordinary collaboration.

| Method | Route | Body or response |
| --- | --- | --- |
| GET | /api/boards/{board_id}/objects | Returns an objects array |
| POST | /api/boards/{board_id}/objects | Send type, x, y, w, h, text. Returns id |
| PATCH | /api/boards/{board_id}/objects/{id} | Send changed fields |
| GET | /api/boards/{board_id}/sync?since={cursor} | Returns updates or a reset snapshot |
| POST | /api/boards/{board_id}/ai | Send kind (cluster, diagram, summary, critique), optional ids and prompt. Returns job id |
| GET | /api/boards/{board_id}/ai/{id} | Status, progress and result |

Object types are sticky, rect, ellipse, text, connector and frame. The server checks board membership before every board operation. Owners manage sharing and board names. Editors and owners can mutate objects, restore versions and use the facilitator. Commenters can also participate in threads. Viewers can read and publish presence.

## Architecture and tradeoffs

- The browser renders HTML objects and SVG edges over a transformed world. Culling skips distant objects. A frame callback coalesces pan renders. A separate optimistic overlay replays pending edits over confirmed registers. An account-and-board-specific localStorage entry holds the latest cached state and pending operations. Offline editing assumes an already open tab. Browser storage quotas apply.
- The REST API and sync handlers share the same field-register CRDT. Each property keeps the largest logical timestamp, actor ID and operation ID tuple. Concurrent position and text changes both survive. Concurrent changes to the same text field choose one complete value. There is no character-level text merge. A deleted register hides tombstoned objects. Client times are bounded against server time.
- PostgreSQL locks the board during event allocation. An insert with a duplicate operation key is ignored, and only accepted events update the materialized cells in that transaction. Sync reads use a consistent snapshot. The first load groups repeated field stamps. Subsequent polls request events after the last cursor. Presence expires from view after ten seconds. The transport uses HTTP polling, without Redis or WebSockets.
- When the log exceeds 2,500 events the server checkpoints visible objects and trims to approximately 2,000 recent events. Older cursors receive full state. Restore creates compensating edits and tombstones. Checkpoints are retained separately.
- The async worker runs in a Node worker thread locally and a Vercel waitUntil task in production. Jobs persist status and progress. The server submits generated objects through the same edit path. The requester gets inverse patches for changed fields and tombstones for new items. Undo sends fresh operations visible to everyone. Undo stacks are per tab and disappear on reload. Critique creates comments outside object undo. Jobs have no durable retry queue.
- Without OPENAI_API_KEY the labelled local facilitator uses keyword grouping, diagram templates, arrow-separated flows and extractive summaries. To enable model generation set OPENAI_API_KEY and optionally OPENAI_MODEL in server environment variables and redeploy. Model requests send board context to OpenAI. Provider failures fall back to local processing.

## Deployment

Import the repository into Vercel using Node 24. Attach a dedicated Neon database with DATABASE_URL. The function initializes tables from drizzle/pg. vercel.json routes board URLs to the static client and API paths to api/index.js. The Vercel entry point honors EVAL_ENABLED, including production. Enable only for evaluation. Facilitation runs locally by default. With MIRRO_HOSTED_AI=true and no direct OpenAI key, Vercel uses AI Gateway with project OIDC to send board context to OpenAI, falling back to local logic on errors. The build script also emits a standalone Worker bundle for a separately provisioned D1 binding. The live site uses PostgreSQL.

## Release review

Read [the engineering report](ENGINEERING_REPORT.md) before release. See [architecture](ARCHITECTURE.md), [API](API_DOCUMENTATION.md), [security](SECURITY.md), [tests](TESTING.md), [deployment](DEPLOYMENT.md) and [changes](CHANGELOG.md). To load local configuration explicitly, copy .env.example to .env and run `node --env-file=.env scripts/local.mjs`. Keep evaluation disabled outside isolated tests.
