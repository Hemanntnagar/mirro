import { facilitate } from "./ai.js";
import { sqliteStatements } from "./sqlite-statements.js";
const roles = ["owner", "editor", "commenter", "viewer"],
  types = ["sticky", "rect", "ellipse", "text", "connector", "frame"];
const fields = new Set([
  "type",
  "x",
  "y",
  "w",
  "h",
  "text",
  "color",
  "from",
  "to",
  "deleted",
  "z",
]);
const uid = () => crypto.randomUUID();
const now = () => Date.now();
let lastClock = 0;
const tick = () => (lastClock = Math.max(lastClock + 1, now() * 1000));
const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
const error = (message, status = 400) => {
  throw Object.assign(new Error(message), { status });
};
const q = (db, operation, ...args) =>
  db.operation
    ? db.operation(operation, args)
    : db.prepare(sqliteStatements[operation]).bind(...args);
const all = async (db, operation, ...args) =>
  (await q(db, operation, ...args).all()).results;
const first = (db, operation, ...args) => q(db, operation, ...args).first();
const run = (db, operation, ...args) => q(db, operation, ...args).run();
const token = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(32)), (x) =>
    x.toString(16).padStart(2, "0"),
  ).join("");
const stamp = (clock, actor, op) =>
  String(clock).padStart(16, "0") + ":" + actor + ":" + op;
async function hashPassword(password, salt = "v2-" + token()) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: new TextEncoder().encode(salt),
      iterations: salt.startsWith("v2-") ? 600000 : 100000,
      hash: "SHA-256",
    },
    key,
    256,
  );
  return (
    salt +
    ":" +
    Array.from(new Uint8Array(bits), (x) =>
      x.toString(16).padStart(2, "0"),
    ).join("")
  );
}
async function legacyPassword(plain, encoded) {
  return (
    !encoded.startsWith("ba:") &&
    (await hashPassword(plain, encoded.split(":")[0])) === encoded
  );
}
// Bind the expiry to the random bearer value through the stored digest.
async function sessionKey(req, db) {
  let t = req.headers.get("Authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if (t?.startsWith("browser.")) {
    const cookie = req.headers
      .get("Cookie")
      ?.split(/;\s*/)
      .find((c) => c.startsWith("mirro_session="))
      ?.slice("mirro_session=".length);
    if (!cookie?.startsWith(t + ".")) error("Invalid session", 401);
    t = cookie.slice(t.length + 1);
  }
  if (!t) error("Sign in required", 401);
  if (/^[a-f0-9]{64}$/.test(t)) return [t, t]; // legacy guests only
  if (
    !/^\d{13}\.(?:ba\.)?[a-f0-9]{64}$/.test(t) ||
    Number(t.split(".")[0]) <= now()
  )
    error("Invalid session", 401);
  const hashed = await digest(t);
  const key = t.slice(0, 13) + ":" + hashed;
  if (t.includes(".ba.") && !(await db.auth?.valid(key)))
    error("Invalid session", 401);
  return [key, hashed];
}
async function digest(t) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(t),
  );
  return (
    "v2:" +
    Array.from(new Uint8Array(bytes), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join("")
  );
}
async function authenticate(db, req) {
  const t = await sessionKey(req, db);
  const user = await first(db, "sessionUser", ...t);
  if (!user) error("Invalid session", 401);
  return user;
}
async function permit(db, req, board, allowed = roles) {
  const token = await sessionKey(req, db);
  const user = await first(db, "boardUser", board, ...token);
  if (!user) error("Invalid session", 401);
  if (!allowed.includes(user.role)) error("Forbidden", 403);
  return user;
}
async function session(db, user, days = 7, version = undefined) {
  await run(db, "expireSessions", String(now()));
  const expires = now() + days * 86400000;
  const t = expires + (db.auth ? ".ba." : ".") + token();
  const key = t.slice(0, 13) + ":" + (await digest(t));
  await run(db, "addSession", key, user);
  if (db.auth) await db.auth.issue(user, key, new Date(expires), version);
  return t;
}
async function createBoard(db, user, name = "Untitled board", workspace) {
  const board = uid();
  let ws = workspace;
  if (ws) {
    if (!(await first(db, "ownedWorkspace", ws, user)))
      error("Workspace not found", 403);
  } else {
    ws = uid();
    await run(db, "addWorkspace", ws, "My workspace", user);
  }
  await db.batch([
    q(db, "addBoard", board, ws, String(name).slice(0, 150), now()),
    q(db, "addGrant", board, user, "owner"),
  ]);
  return board;
}
const rowsToObjects = (rows) =>
  rows
    .map((r) => ({ id: r.object, ...JSON.parse(r.data) }))
    .filter((o) => !o.deleted);
async function objects(db, board) {
  if (db.objectList) return JSON.parse(await db.objectList(board));
  return rowsToObjects(await all(db, "groupedObjects", board));
}
function sanitize(patch, create = false) {
  let result = {};
  for (const [k, v] of Object.entries(patch || {})) {
    if (!fields.has(k)) continue;
    if (["x", "y", "w", "h", "z"].includes(k)) {
      if (typeof v !== "number" || !Number.isFinite(v) || Math.abs(v) > 1e7)
        error("Invalid geometry");
      result[k] = v;
    } else if (k === "type") {
      if (!types.includes(v)) error("Invalid object type");
      result[k] = v;
    } else if (k === "deleted") result[k] = !!v;
    else if (typeof v === "string")
      result[k] = v.slice(0, k === "text" ? 10000 : 128);
  }
  if (create)
    result = {
      type: "sticky",
      x: 0,
      y: 0,
      w: 180,
      h: 140,
      text: "",
      ...result,
      deleted: false,
    };
  return result;
}
async function apply(db, board, actor, edits) {
  let statements = [],
    ops = [];
  const validated = edits.map((e) => {
    if (
      !e ||
      typeof e.id !== "string" ||
      !e.id ||
      e.id.length > 120 ||
      !e.patch ||
      typeof e.patch !== "object" ||
      Array.isArray(e.patch)
    )
      error("Invalid edit");
    return { ...e, patch: sanitize(e.patch) };
  });
  for (const e of validated) {
    const patch = e.patch;
    const op = typeof e.op === "string" && e.op.length < 130 ? e.op : uid();
    const clock = Number.isSafeInteger(e.clock)
      ? Math.min(e.clock, now() * 1000 + 1000000)
      : tick();
    lastClock = Math.max(lastClock, clock);
    const s = stamp(clock, actor, op);
    const payload = { id: e.id, patch, stamp: s, op };
    if (db.append) {
      ops.push(payload);
      continue;
    }
    const encoded = JSON.stringify(payload);
    const opStatements = [
      q(
        db,
        "appendEvent",
        board,
        board + ":" + actor + ":" + op,
        encoded,
        now(),
      ),
    ];
    for (const [key, value] of Object.entries(patch))
      opStatements.push(
        q(
          db,
          "appendCell",
          board,
          e.id,
          key,
          JSON.stringify(value),
          s,
          board + ":" + actor + ":" + op,
          encoded,
        ),
      );
    if (statements.length + opStatements.length > 80) {
      await db.batch(statements);
      statements = [];
    }
    statements.push(...opStatements);
  }
  if (db.append && ops.length) await db.append(board, actor, ops);
  if (statements.length) await db.batch(statements);
  // Materialized field registers are the compact state. Periodically retain a
  // bounded suffix of the operation log; stale replicas request a full snapshot.
  if (edits.length) {
    const cutoff = await first(db, "compactionCheck", board);
    if (cutoff) {
      await snapshot(db, board, "Automatic checkpoint");
      await run(
        db,
        "trimEvents",
        board,
        (await first(db, "compactionCutoff", board))?.seq || cutoff.seq,
      );
    }
  }
  return ops;
}
async function snapshot(db, board, name) {
  const data = await objects(db, board);
  const id = uid();
  await run(db, "addVersion", id, board, name, now(), JSON.stringify(data));
  return id;
}
async function initialState(db, board) {
  const data = await sync(db, board, 0);
  const dictionary = new Map();
  for (const o of data.objects) {
    const fields = Object.entries(o._stamps);
    const common = fields[0]?.[1];
    if (!dictionary.has(common)) dictionary.set(common, dictionary.size);
    o._base = dictionary.get(common);
    delete o._stamps;
    for (const [key, value] of fields)
      if (value !== common) (o._stamps ??= {})[key] = value;
  }
  return { ...data, stamps: [...dictionary.keys()] };
}
async function sync(db, board, since) {
  if (since) {
    const a = await db.batch([
      q(db, "eventBounds", board),
      q(db, "eventRange", board, since),
    ]);
    const meta = a[0].results[0],
      rows = a[1].results;
    if (since >= meta.oldest - 1 && since <= meta.cursor)
      return {
        cursor: rows.at(-1)?.seq ?? since,
        updates: rows.map((r) => JSON.parse(r.payload)),
      };
  }
  const full = await db.batch([
    q(db, "cursor", board),
    q(db, "snapshot", board),
  ]);
  return {
    cursor: full[0].results[0].cursor,
    objects: full[1].results.map((r) => ({
      id: r.object,
      ...JSON.parse(r.data),
      _stamps: JSON.parse(r.stamps),
    })),
    reset: true,
  };
}
const seed = [
  {
    type: "text",
    x: 0,
    y: 0,
    w: 1000,
    h: 80,
    text: "Sprint 24 Retro",
    color: "transparent",
  },
  .../** @type {[string,string,string[]][]} */ ([
    [
      "🎉  What went well?",
      "#b4eed2",
      [
        "Shipped dark mode ahead of schedule",
        "Pair programming really helped!",
        "Zero downtime during release",
        "Loved the new demo format",
      ],
    ],
    [
      "🌧️  What was tricky?",
      "#ffc6be",
      [
        "Too many meetings on Mondays",
        "Flaky tests slowed us down",
        "Unclear handoff from design",
        "PRs sat in review for days",
      ],
    ],
    [
      "🚀  What to try next?",
      "#ffea94",
      [
        "Block out focus time",
        "Rotate the review buddy weekly",
        "Add a release checklist",
        "Start a Friday learning hour",
      ],
    ],
  ]).flatMap(([text, color, notes], i) => {
    const x = i * 344;
    return [
      { type: "text", x, y: 110, w: 312, h: 55, text, color: "transparent" },
      ...notes.map((text, j) => ({
        type: "sticky",
        x: x + 164 * (j % 2),
        y: 182 + 164 * Math.floor(j / 2),
        w: 148,
        h: 148,
        text,
        color,
      })),
    ];
  }),
];

async function api(req, env, ctx) {
  const db = env.DB,
    url = new URL(req.url),
    path = url.pathname,
    method = req.method;
  if (path === "/api/health" && method === "GET") return json({ ok: true });
  if (path === "/api/ready" && method === "GET") {
    await first(db, "ready");
    return json({ ok: true });
  }
  if (!["GET", "POST", "PATCH"].includes(method))
    error("Method not allowed", 405);
  if (path === "/api/auth/logout" && method === "POST") {
    await run(db, "logout", ...(await sessionKey(req, db)));
    return json({ ok: true });
  }
  const body = async () => {
    if (!req.body) return {};
    const reader = req.body.getReader(),
      decoder = new TextDecoder();
    let raw = "",
      size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 2097152) {
        await reader.cancel();
        error("Request too large", 413);
      }
      raw += decoder.decode(value, { stream: true });
    }
    raw += decoder.decode();
    if (!raw) return {};
    try {
      const data = JSON.parse(raw);
      if (data && typeof data === "object" && !Array.isArray(data)) return data;
    } catch {}
    error("Expected a JSON object");
  };
  if (path === "/api/eval/session" && method === "POST") {
    if (env.EVAL_ENABLED !== "true" && env.EVAL_ENABLED !== "1")
      error("Evaluation disabled", 404);
    const accounts = {};
    for (const role of roles) {
      const id = uid();
      await run(db, "addGuest", id, role[0].toUpperCase() + role.slice(1));
      accounts[role] = { id, token: await session(db, id) };
    }
    const board = await createBoard(db, accounts.owner.id, "Evaluation board");
    await db.batch(
      roles
        .slice(1)
        .map((role) => q(db, "addGrant", board, accounts[role].id, role)),
    );
    return json(
      {
        board_id: board,
        ...Object.fromEntries(
          roles.map((r) => [r + "_token", accounts[r].token]),
        ),
      },
      201,
    );
  }
  if (path === "/api/auth/guest" && method === "POST") {
    const b = await body(),
      id = uid(),
      name = String(b.name || "Guest designer").slice(0, 50);
    await run(db, "addGuest", id, name);
    return json({ token: await session(db, id, 365), user: { id, name } });
  }
  if (path === "/api/auth/register" && method === "POST") {
    const b = await body(),
      email = String(b.email || "")
        .trim()
        .toLowerCase();
    if (
      email.length > 254 ||
      !/^[^\s@]+@[^\s@]+$/.test(email) ||
      typeof b.password !== "string" ||
      b.password.length > 1024 ||
      b.password.length < 8
    )
      error("Valid email and password of at least 8 characters required");
    if (await first(db, "emailOwner", email))
      error("Email already in use", 409);
    const name = String(b.name || email.split("@")[0]).slice(0, 50);
    if (db.auth) {
      const guest = b.keepGuest === true ? await authenticate(db, req) : null;
      if (guest?.email) error("Already registered", 409);
      const user = { id: guest?.id ?? uid(), name, email };
      const version = await db.auth.register(user, b.password, !!guest);
      return json({ user, token: await session(db, user.id, 7, version) }, 201);
    }
    if (b.keepGuest === true) {
      const guest = await authenticate(db, req);
      if (guest.email) error("Already registered", 409);
      const updated = await first(
        db,
        "upgradeGuest",
        name,
        email,
        await hashPassword(b.password),
        guest.id,
      );
      if (!updated) error("Account changed", 409);
      await run(db, "revokeSessions", guest.id);
      return json(
        {
          token: await session(db, guest.id),
          user: { id: guest.id, name, email },
        },
        201,
      );
    }
    const id = uid();
    const inserted = await first(
      db,
      "register",
      id,
      name,
      email,
      await hashPassword(b.password),
    );
    if (!inserted) error("Email already in use", 409);
    return json(
      { token: await session(db, id), user: { id, name, email } },
      201,
    );
  }
  if (path === "/api/auth/recovery-code" && method === "POST") {
    const user = await authenticate(db, req);
    const { password } = await body();
    if (db.auth) {
      const code = token();
      await db.auth.issueCode(
        user.id,
        password,
        await digest(code),
        legacyPassword,
      );
      return json({ code });
    }
    const account = await first(db, "password", user.id);
    if (
      !account?.password ||
      typeof password !== "string" ||
      password.length > 1024 ||
      (await hashPassword(password, account.password.split(":")[0])) !==
        account.password
    )
      error("Confirm your current password", 401);
    const code = token();
    await run(db, "saveCode", user.id, await digest(code));
    return json({ code });
  }
  if (path === "/api/auth/recover" && method === "POST") {
    const { code, password } = await body();
    if (
      typeof code !== "string" ||
      !/^[0-9a-f]{64}$/.test(code) ||
      typeof password !== "string" ||
      password.length < 8 ||
      password.length > 1024
    )
      error("Provide a recovery code and a new password of 8–1024 characters");
    const key = await digest(code);
    const match = await first(db, "findCode", key);
    if (!match) error("Invalid recovery code", 401);
    if (db.auth) {
      await db.auth.reset(match.account, key, password);
      return json({ ok: true });
    }
    const hash = await hashPassword(password);
    // A unique new password hash ties revocation to the winning reset in this transaction.
    const result = await db.batch([
      q(db, "resetPassword", hash, match.account, match.account, key),
      q(db, "revokeAfterReset", match.account, match.account, hash),
      q(db, "consumeCode", match.account, key),
      q(db, "confirmReset", match.account, hash),
    ]);
    if (!result[3].results.length) error("Invalid recovery code", 401);
    return json({ ok: true });
  }
  if (path === "/api/auth/login" && method === "POST") {
    const b = await body(),
      u = await first(
        db,
        "accountByEmail",
        String(b.email || "")
          .trim()
          .toLowerCase(),
      );
    if (db.auth) {
      const version = await db.auth.verify(u, b.password, legacyPassword);
      if (!version) error("Invalid login", 401);
      return json({
        token: await session(db, u.id, 7, version),
        user: { id: u.id, name: u.name, email: u.email },
      });
    }
    if (
      typeof b.password !== "string" ||
      b.password.length > 1024 ||
      !u?.password ||
      (await hashPassword(
        String(b.password || ""),
        u.password.split(":")[0],
      )) !== u.password
    )
      error("Invalid login", 401);
    if (!u.password.startsWith("v2-"))
      await run(
        db,
        "refreshPassword",
        await hashPassword(b.password),
        u.id,
        u.password,
      );
    return json({
      token: await session(db, u.id),
      user: { id: u.id, name: u.name, email: u.email },
    });
  }
  if (path === "/api/me") {
    return json(await authenticate(db, req));
  }
  if (path === "/api/workspaces") {
    const user = await authenticate(db, req);
    if (method === "POST") {
      const b = await body(),
        id = uid();
      await run(
        db,
        "addWorkspace",
        id,
        String(b.name || "Workspace").slice(0, 100),
        user.id,
      );
      return json({ id });
    }
    return json({
      workspaces: await all(db, "workspaces", user.id),
    });
  }
  if (path === "/api/boards") {
    const user = await authenticate(db, req);
    if (method === "POST") {
      const b = await body(),
        board = await createBoard(db, user.id, b.name, b.workspace);
      if (b.template === "demo")
        await apply(
          db,
          board,
          user.id,
          seed.map((o) => ({ id: uid(), patch: sanitize(o, true) })),
        );
      if (["retro", "journey"].includes(b.template))
        await apply(
          db,
          board,
          user.id,
          (b.template === "journey"
            ? ["Discover", "Evaluate", "Start", "Use", "Return"]
            : ["Went well", "To improve", "Action items"]
          ).map((t, i) => ({
            id: uid(),
            patch: sanitize(
              {
                type: "frame",
                x: i * 320,
                y: 0,
                w: 300,
                h: 500,
                text: t,
                color: "#f4f5fa",
              },
              true,
            ),
          })),
        );
      return json({ id: board, board_id: board }, 201);
    }
    return json({
      boards: await all(db, "boards", user.id),
    });
  }
  if (path.startsWith("/api/invite/")) {
    if (method !== "POST") error("Method not allowed", 405);
    const user = await authenticate(db, req),
      code = path.split("/").pop(),
      inv = await first(db, "invite", code);
    if (!inv || !/^\d{13}\./.test(code) || Number(code.split(".")[0]) <= now())
      error("Invite not found or expired", 404);
    await run(db, "acceptInvite", inv.board, user.id, inv.role);
    const grant = await first(db, "role", inv.board, user.id);
    return json({ board_id: inv.board, role: grant.role });
  }
  if (path === "/api/notifications") {
    const u = await authenticate(db, req);
    if (method === "POST") await run(db, "markRead", u.id);
    return json({
      notifications: await all(db, "notifications", u.id),
    });
  }
  const m = path.match(/^\/api\/boards\/([^/]+)(?:\/(.*))?$/);
  if (!m) error("Not found", 404);
  const board = m[1],
    route = m[2] || "";
  const u = await permit(db, req, board);
  if (["ai", "share"].includes(route) && method !== "POST")
    error("Method not allowed", 405);
  if (
    ["objects", "sync", "presence", "versions", "comments"].includes(route) &&
    method === "PATCH"
  )
    error("Method not allowed", 405);
  const edit = () => {
    if (!["owner", "editor"].includes(u.role)) error("Editing forbidden", 403);
  };
  if (
    !route &&
    method === "GET" &&
    url.searchParams.has("initial") &&
    db.initial
  ) {
    return json({ ...(await db.initial(board)), role: u.role, user: u });
  }
  if (!route) {
    if (method === "PATCH") {
      if (u.role !== "owner") error("Forbidden", 403);
      const b = await body();
      await run(
        db,
        "renameBoard",
        String(b.name || "Untitled board").slice(0, 150),
        board,
      );
    }
    return json({
      ...(await first(db, "board", board)),
      role: u.role,
      user: u,
      ...(url.searchParams.has("initial")
        ? { initial: await initialState(db, board) }
        : {}),
    });
  }
  if (route === "objects") {
    if (method === "GET" && db.objectList)
      return new Response('{"objects":' + (await db.objectList(board)) + "}", {
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
        },
      });
    if (method === "GET") return json({ objects: await objects(db, board) });
    edit();
    const b = await body(),
      id = uid();
    await apply(db, board, u.id, [{ id, patch: sanitize(b, true) }]);
    return json({ id }, 201);
  }
  if (route.startsWith("objects/") && method === "PATCH") {
    edit();
    const id = route.split("/")[1];
    if (!(await first(db, "objectExists", board, id)))
      error("Object not found", 404);
    await apply(db, board, u.id, [{ id, patch: sanitize(await body()) }]);
    return json({ id });
  }
  if (route === "sync") {
    if (method === "POST") {
      edit();
      const b = await body();
      if (!Array.isArray(b.edits) || b.edits.length > 100)
        error("Invalid batch");
      await apply(db, board, u.id, b.edits);
      return json({ ok: true });
    }
    const since = Number(url.searchParams.get("since") || 0);
    if (!Number.isSafeInteger(since) || since < 0) error("Invalid cursor");
    return json(await sync(db, board, since));
  }
  if (route === "presence") {
    const b = await body();
    if (method === "POST" && typeof b.client === "string")
      await run(
        db,
        "setPresence",
        board,
        b.client.slice(0, 100),
        u.id,
        u.name,
        /^#[a-f0-9]{6}$/i.test(b.color) ? String(b.color) : "#6257db",
        Number(b.x) || 0,
        Number(b.y) || 0,
        now(),
      );
    return json({
      users: await all(db, "presence", board, now() - 10000),
    });
  }
  if (route === "share") {
    if (u.role !== "owner") error("Forbidden", 403);
    const b = await body();
    if (!roles.slice(1).includes(b.role)) error("Invalid role");
    await run(db, "expireInvites", String(now()));
    const code = now() + 7 * 86400000 + "." + token();
    await run(db, "addInvite", code, board, b.role);
    return json({ code, url: url.origin + "/?invite=" + code });
  }
  if (route === "members") {
    return json({
      members: await all(db, "members", board),
    });
  }
  if (route === "comments") {
    if (method === "GET")
      return json({
        comments: await all(db, "comments", board),
      });
    if (u.role === "viewer") error("Forbidden", 403);
    const b = await body(),
      id = uid();
    if (typeof b.text !== "string" || !b.text.trim()) error("Comment required");
    await run(
      db,
      "addComment",
      id,
      board,
      String(b.object || ""),
      u.id,
      u.name,
      String(b.text).slice(0, 4000),
      b.parent || null,
      now(),
    );
    const members = await all(db, "mentionCandidates", board);
    for (const member of members)
      if (
        member.id !== u.id &&
        b.text.toLowerCase().includes("@" + member.name.toLowerCase())
      )
        await run(
          db,
          "notify",
          uid(),
          member.id,
          board,
          u.name + " mentioned you: " + b.text.slice(0, 200),
          now(),
        );
    return json({ id }, 201);
  }
  if (route.startsWith("comments/") && method === "PATCH") {
    if (u.role === "viewer") error("Forbidden", 403);
    const b = await body();
    await run(db, "resolve", b.resolved ? 1 : 0, board, route.split("/")[1]);
    return json({ ok: true });
  }
  if (route === "versions") {
    if (method === "GET")
      return json({
        versions: await all(db, "versions", board),
      });
    edit();
    const b = await body(),
      id = await snapshot(
        db,
        board,
        String(b.name || "Checkpoint").slice(0, 100),
      );
    return json({ id });
  }
  if (route.startsWith("versions/") && method === "POST") {
    edit();
    const version = await first(db, "version", board, route.split("/")[1]);
    if (!version) error("Version not found", 404);
    await snapshot(db, board, "Before restore");
    const old = await objects(db, board),
      next = JSON.parse(version.data),
      ids = new Set(next.map((o) => o.id));
    await apply(db, board, u.id, [
      ...old
        .filter((o) => !ids.has(o.id))
        .map((o) => ({ id: o.id, patch: { deleted: true } })),
      ...next.map((o) => ({ id: o.id, patch: { ...o, deleted: false } })),
    ]);
    return json({ ok: true });
  }
  if (route === "ai") {
    edit();
    const b = await body(),
      kind = b.kind;
    if (!["cluster", "diagram", "summary", "critique"].includes(kind))
      error("Invalid AI task");
    if (
      b.ids != null &&
      (!Array.isArray(b.ids) ||
        b.ids.length > 2000 ||
        b.ids.some((x) => typeof x !== "string" || x.length > 120))
    )
      error("Invalid selection");
    await limit(db, "ai:" + u.id, 10);
    const id = uid();
    await run(db, "addJob", id, board, u.id, kind, "queued", 0, null, now());
    const work = (async () => {
      try {
        await run(db, "startJob", "running", 25, id);
        const os = await objects(db, board),
          result = await (env.facilitate || facilitate)(
            env,
            kind,
            os,
            String(b.prompt || "").slice(0, 2000),
            b.ids,
          );
        await run(db, "jobProgress", id);
        const before = Object.fromEntries(os.map((o) => [o.id, o]));
        const edits = result.edits.map((o) => ({
          id: o.id || uid(),
          patch:
            o.id && Object.hasOwn(before, o.id)
              ? sanitize(o)
              : sanitize(o, true),
        }));
        await apply(db, board, u.id, edits);
        for (const c of result.comments || []) {
          if (before[c.object])
            await run(
              db,
              "addAiComment",
              uid(),
              board,
              c.object,
              u.id,
              "Mirro facilitator",
              String(c.text).slice(0, 4000),
              now(),
            );
        }
        await run(
          db,
          "completeJob",
          "done",
          100,
          JSON.stringify({
            ...result,
            edits,
            before: edits.map((e) => ({
              id: e.id,
              patch: Object.hasOwn(before, e.id)
                ? Object.fromEntries(
                    Object.keys(e.patch).map((k) => [k, before[e.id][k] ?? ""]),
                  )
                : { deleted: true },
            })),
          }),
          id,
        );
      } catch (e) {
        await run(
          db,
          "failJob",
          "failed",
          JSON.stringify({ error: "Facilitator failed" }),
          id,
        );
      }
    })();
    ctx.waitUntil(work);
    return json({ id }, 202);
  }
  if (route.startsWith("ai/")) {
    const j = await first(db, "job", board, route.split("/")[1]);
    if (!j) error("Job not found", 404);
    if (
      ["running", "queued"].includes(j.status) &&
      now() - j.created > 120000
    ) {
      await run(
        db,
        "expireJob",
        JSON.stringify({
          error: "Worker interrupted. Review board changes before retrying.",
        }),
        j.id,
      );
      const latest = await first(db, "job", board, j.id);
      return json({
        ...latest,
        result: latest.result ? JSON.parse(latest.result) : null,
      });
    }
    return json({ ...j, result: j.result ? JSON.parse(j.result) : null });
  }
  error("Not found", 404);
}
async function limit(db, key, max) {
  const period = Math.floor(now() / 60000);
  const row = await first(
    db,
    "hitQuota",
    await digest(period + ":" + key),
    period,
  );
  if (row.hits > max) error("Please retry later", 429);
  if (row.hits === 1) await run(db, "expireQuotas", period - 1);
}
// The public marker binds a tab to a cookie without exposing the bearer to browser storage.
async function browserSession(req, response, path) {
  const url = new URL(req.url);
  const secure = url.protocol === "https:";

  const flags =
    "; Path=/api; HttpOnly; SameSite=Strict" + (secure ? "; Secure" : "");
  if (path === "/api/auth/logout") {
    response.headers.set("Set-Cookie", "mirro_session=; Max-Age=0" + flags);
  } else if (
    ["/api/auth/guest", "/api/auth/register", "/api/auth/login"].includes(path)
  ) {
    const data = await response.json();
    const marker = "browser." + uid();
    const seconds = Math.ceil(
      (Number(data.token.split(".")[0]) - now()) / 1000,
    );
    response = json({ ...data, token: marker }, response.status);
    response.headers.set(
      "Set-Cookie",
      "mirro_session=" +
        marker +
        "." +
        data.token +
        "; Max-Age=" +
        seconds +
        flags,
    );
  }
  return response;
}
export async function handle(req, env, ctx) {
  const started = now(),
    requestId = uid(),
    path = new URL(req.url).pathname;
  const auth = path.startsWith("/api/auth/");
  let response;
  try {
    if (auth || path === "/api/eval/session")
      await limit(env.DB, "auth:" + (env.clientIP || "shared"), 60);
    const browser = auth && req.headers.get("X-Mirro-Session") === "browser";
    const url = new URL(req.url);
    if (
      browser &&
      url.protocol !== "https:" &&
      !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)
    )
      error("HTTPS required", 403);
    if (browser && req.headers.get("Origin") !== new URL(req.url).origin)
      error("Same origin required", 403);
    response = await api(req, env, ctx);
    if (browser && response.ok)
      response = await browserSession(req, response, path);
  } catch (e) {
    const status =
      Number.isInteger(e.status) && e.status >= 400 && e.status < 500
        ? e.status
        : 500;
    response = json(
      { error: status === 500 ? "Internal server error" : e.message },
      status,
    );
  }
  response.headers.set("X-Request-Id", requestId);
  response.headers.set("X-Content-Type-Options", "nosniff");
  const durationMs = now() - started;
  if (
    auth ||
    response.status >= 400 ||
    durationMs > 500 ||
    path.endsWith("/share") ||
    path.endsWith("/ai")
  )
    console.log(
      JSON.stringify({
        requestId,
        event: auth
          ? "auth"
          : path.endsWith("/share")
            ? "share"
            : path.endsWith("/ai")
              ? "ai"
              : "api",
        status: response.status,
        durationMs,
      }),
    );
  return response;
}
