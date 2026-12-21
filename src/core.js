import { facilitate } from "./ai.js";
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
const q = (db, sql, ...args) => db.prepare(sql).bind(...args);
const all = async (db, sql, ...args) =>
  (await q(db, sql, ...args).all()).results;
const first = (db, sql, ...args) => q(db, sql, ...args).first();
const run = (db, sql, ...args) => q(db, sql, ...args).run();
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
// Bind the expiry to the random bearer value through the stored digest.
async function sessionKey(req) {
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
  if (!/^\d{13}\.[a-f0-9]{64}$/.test(t) || Number(t.split(".")[0]) <= now())
    error("Invalid session", 401);
  const hashed = await digest(t);
  return [t.slice(0, 13) + ":" + hashed, hashed];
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
  const t = await sessionKey(req);
  const user = await first(
    db,
    "SELECT a.id,a.name,a.email FROM sessions s JOIN accounts a ON s.account_id=a.id WHERE s.token IN (?,?) AND (a.email IS NULL OR s.token LIKE '_____________:v2:%' OR s.token LIKE 'v2:%')",
    ...t,
  );
  if (!user) error("Invalid session", 401);
  return user;
}
async function permit(db, req, board, allowed = roles) {
  const token = await sessionKey(req);
  const user = await first(
    db,
    "SELECT a.id,a.name,a.email,g.role FROM sessions s JOIN accounts a ON a.id=s.account_id LEFT JOIN grants g ON g.account=a.id AND g.board=? WHERE s.token IN (?,?) AND (a.email IS NULL OR s.token LIKE '_____________:v2:%' OR s.token LIKE 'v2:%')",
    board,
    ...token,
  );
  if (!user) error("Invalid session", 401);
  if (!allowed.includes(user.role)) error("Forbidden", 403);
  return user;
}
async function session(db, user, days = 7) {
  await run(
    db,
    "DELETE FROM sessions WHERE token LIKE '_____________:v2:%' AND token<?",
    String(now()),
  );
  const t = now() + days * 86400000 + "." + token();
  await run(
    db,
    "INSERT INTO sessions VALUES(?,?)",
    t.slice(0, 13) + ":" + (await digest(t)),
    user,
  );
  return t;
}
async function createBoard(db, user, name = "Untitled board", workspace) {
  const board = uid();
  let ws = workspace;
  if (ws) {
    if (
      !(await first(
        db,
        "SELECT id FROM workspaces WHERE id=? AND owner=?",
        ws,
        user,
      ))
    )
      error("Workspace not found", 403);
  } else {
    ws = uid();
    await run(
      db,
      "INSERT INTO workspaces VALUES(?,?,?)",
      ws,
      "My workspace",
      user,
    );
  }
  await db.batch([
    q(
      db,
      "INSERT INTO boards VALUES(?,?,?,?)",
      board,
      ws,
      String(name).slice(0, 150),
      now(),
    ),
    q(db, "INSERT INTO grants VALUES(?,?,?)", board, user, "owner"),
  ]);
  return board;
}
const rowsToObjects = (rows) =>
  rows
    .map((r) => ({ id: r.object, ...JSON.parse(r.data) }))
    .filter((o) => !o.deleted);
async function objects(db, board) {
  if (db.objectList) return JSON.parse(await db.objectList(board));
  return rowsToObjects(
    await all(
      db,
      "SELECT object,json_group_object(field,json(value)) AS data FROM cells WHERE board=? GROUP BY object",
      board,
    ),
  );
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
        "INSERT OR IGNORE INTO events(board,op,payload,created) VALUES(?,?,?,?)",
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
          "INSERT INTO cells(board,object,field,value,stamp) SELECT ?,?,?,?,? WHERE EXISTS (SELECT 1 FROM events WHERE op=? AND payload=?) ON CONFLICT(board,object,field) DO UPDATE SET value=excluded.value,stamp=excluded.stamp WHERE excluded.stamp > cells.stamp",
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
    const cutoff = await first(
      db,
      "SELECT seq FROM events WHERE board=? ORDER BY seq DESC LIMIT 1 OFFSET 2500",
      board,
    );
    if (cutoff) {
      await snapshot(db, board, "Automatic checkpoint");
      await run(
        db,
        "DELETE FROM events WHERE board=? AND seq<=?",
        board,
        (
          await first(
            db,
            "SELECT seq FROM events WHERE board=? ORDER BY seq DESC LIMIT 1 OFFSET 2000",
            board,
          )
        )?.seq || cutoff.seq,
      );
    }
  }
  return ops;
}
async function snapshot(db, board, name) {
  const data = await objects(db, board);
  const id = uid();
  await run(
    db,
    "INSERT INTO versions VALUES(?,?,?,?,?)",
    id,
    board,
    name,
    now(),
    JSON.stringify(data),
  );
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
      q(
        db,
        "SELECT COALESCE(MAX(seq),0) AS cursor,COALESCE(MIN(seq),0) AS oldest FROM events WHERE board=?",
        board,
      ),
      q(
        db,
        "SELECT seq,payload FROM events WHERE board=? AND seq>? ORDER BY seq LIMIT 1500",
        board,
        since,
      ),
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
    q(
      db,
      "SELECT COALESCE(MAX(seq),0) AS cursor FROM events WHERE board=?",
      board,
    ),
    q(
      db,
      "SELECT object,json_group_object(field,json(value)) AS data,json_group_object(field,stamp) AS stamps FROM cells WHERE board=? GROUP BY object",
      board,
    ),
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
    type: "frame",
    x: 25,
    y: 25,
    w: 715,
    h: 310,
    text: "01 / DISCOVERY",
    color: "#f3f5fa",
  },
  {
    type: "sticky",
    x: 65,
    y: 100,
    w: 185,
    h: 175,
    text: "Make onboarding feel effortless",
    color: "#ffe38f",
  },
  {
    type: "sticky",
    x: 280,
    y: 100,
    w: 185,
    h: 175,
    text: "Explore collaboration features",
    color: "#c9e7fc",
  },
  {
    type: "sticky",
    x: 495,
    y: 100,
    w: 185,
    h: 175,
    text: "Listen to customer feedback",
    color: "#d9efb5",
  },
  {
    type: "frame",
    x: 25,
    y: 390,
    w: 715,
    h: 310,
    text: "02 / PRODUCT FLOW",
    color: "#f3f5fa",
  },
  {
    type: "rect",
    x: 65,
    y: 510,
    w: 165,
    h: 80,
    text: "User",
    color: "#e7edfd",
  },
  {
    type: "rect",
    x: 300,
    y: 510,
    w: 165,
    h: 80,
    text: "Workspace",
    color: "#e7edfd",
  },
  {
    type: "rect",
    x: 535,
    y: 510,
    w: 165,
    h: 80,
    text: "Insight",
    color: "#e7edfd",
  },
  { type: "connector", x: 230, y: 550, w: 70, h: 0, text: "" },
  { type: "connector", x: 465, y: 550, w: 70, h: 0, text: "" },
];
async function api(req, env, ctx) {
  const db = env.DB,
    url = new URL(req.url),
    path = url.pathname,
    method = req.method;
  if (path === "/api/health" && method === "GET") return json({ ok: true });
  if (path === "/api/ready" && method === "GET") {
    await first(db, "SELECT id FROM accounts LIMIT 1");
    return json({ ok: true });
  }
  if (!["GET", "POST", "PATCH"].includes(method))
    error("Method not allowed", 405);
  if (path === "/api/auth/logout" && method === "POST") {
    await run(
      db,
      "DELETE FROM sessions WHERE token IN (?,?)",
      ...(await sessionKey(req)),
    );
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
      await run(
        db,
        "INSERT INTO accounts(id,name) VALUES(?,?)",
        id,
        role[0].toUpperCase() + role.slice(1),
      );
      accounts[role] = { id, token: await session(db, id) };
    }
    const board = await createBoard(db, accounts.owner.id, "Evaluation board");
    await db.batch(
      roles
        .slice(1)
        .map((role) =>
          q(
            db,
            "INSERT INTO grants VALUES(?,?,?)",
            board,
            accounts[role].id,
            role,
          ),
        ),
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
    await run(db, "INSERT INTO accounts(id,name) VALUES(?,?)", id, name);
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
    if (await first(db, "SELECT id FROM accounts WHERE email=?", email))
      error("Email already in use", 409);
    const name = String(b.name || email.split("@")[0]).slice(0, 50);
    if (b.keepGuest === true) {
      const guest = await authenticate(db, req);
      if (guest.email) error("Already registered", 409);
      const updated = await first(
        db,
        "UPDATE accounts SET name=?,email=?,password=? WHERE id=? AND email IS NULL RETURNING id",
        name,
        email,
        await hashPassword(b.password),
        guest.id,
      );
      if (!updated) error("Account changed", 409);
      await run(db, "DELETE FROM sessions WHERE account_id=?", guest.id);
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
      "INSERT INTO accounts VALUES(?,?,?,?) ON CONFLICT(email) DO NOTHING RETURNING id",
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
    const account = await first(
      db,
      "SELECT password FROM accounts WHERE id=?",
      user.id,
    );
    if (
      !account?.password ||
      typeof password !== "string" ||
      password.length > 1024 ||
      (await hashPassword(password, account.password.split(":")[0])) !==
        account.password
    )
      error("Confirm your current password", 401);
    const code = token();
    await run(
      db,
      "INSERT INTO recovery_codes(account,digest) VALUES(?,?) ON CONFLICT(account) DO UPDATE SET digest=excluded.digest",
      user.id,
      await digest(code),
    );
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
    const match = await first(
      db,
      "SELECT account FROM recovery_codes WHERE digest=?",
      key,
    );
    if (!match) error("Invalid recovery code", 401);
    const hash = await hashPassword(password);
    // A unique new password hash ties revocation to the winning reset in this transaction.
    const result = await db.batch([
      q(
        db,
        "UPDATE accounts SET password=? WHERE id=? AND EXISTS (SELECT 1 FROM recovery_codes WHERE account=? AND digest=?)",
        hash,
        match.account,
        match.account,
        key,
      ),
      q(
        db,
        "DELETE FROM sessions WHERE account_id=? AND EXISTS (SELECT 1 FROM accounts WHERE id=? AND password=?)",
        match.account,
        match.account,
        hash,
      ),
      q(
        db,
        "DELETE FROM recovery_codes WHERE account=? AND digest=?",
        match.account,
        key,
      ),
      q(
        db,
        "SELECT id FROM accounts WHERE id=? AND password=?",
        match.account,
        hash,
      ),
    ]);
    if (!result[3].results.length) error("Invalid recovery code", 401);
    return json({ ok: true });
  }
  if (path === "/api/auth/login" && method === "POST") {
    const b = await body(),
      u = await first(
        db,
        "SELECT * FROM accounts WHERE email=?",
        String(b.email || "")
          .trim()
          .toLowerCase(),
      );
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
        "UPDATE accounts SET password=? WHERE id=? AND password=?",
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
        "INSERT INTO workspaces VALUES(?,?,?)",
        id,
        String(b.name || "Workspace").slice(0, 100),
        user.id,
      );
      return json({ id });
    }
    return json({
      workspaces: await all(
        db,
        "SELECT * FROM workspaces WHERE owner=?",
        user.id,
      ),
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
      boards: await all(
        db,
        "SELECT b.*,g.role,w.name AS workspace_name FROM boards b JOIN grants g ON b.id=g.board JOIN workspaces w ON w.id=b.workspace WHERE g.account=? ORDER BY b.created DESC",
        user.id,
      ),
    });
  }
  if (path.startsWith("/api/invite/")) {
    if (method !== "POST") error("Method not allowed", 405);
    const user = await authenticate(db, req),
      code = path.split("/").pop(),
      inv = await first(db, "SELECT * FROM invites WHERE code=?", code);
    if (!inv || !/^\d{13}\./.test(code) || Number(code.split(".")[0]) <= now())
      error("Invite not found or expired", 404);
    await run(
      db,
      "INSERT OR IGNORE INTO grants VALUES(?,?,?)",
      inv.board,
      user.id,
      inv.role,
    );
    const grant = await first(
      db,
      "SELECT role FROM grants WHERE board=? AND account=?",
      inv.board,
      user.id,
    );
    return json({ board_id: inv.board, role: grant.role });
  }
  if (path === "/api/notifications") {
    const u = await authenticate(db, req);
    if (method === "POST")
      await run(db, "UPDATE notifications SET read=1 WHERE account=?", u.id);
    return json({
      notifications: await all(
        db,
        "SELECT * FROM notifications WHERE account=? ORDER BY created DESC LIMIT 100",
        u.id,
      ),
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
        "UPDATE boards SET name=? WHERE id=?",
        String(b.name || "Untitled board").slice(0, 150),
        board,
      );
    }
    return json({
      ...(await first(db, "SELECT * FROM boards WHERE id=?", board)),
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
    if (
      !(await first(
        db,
        "SELECT object FROM cells WHERE board=? AND object=? LIMIT 1",
        board,
        id,
      ))
    )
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
        "INSERT INTO presence VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(board,client) DO UPDATE SET x=excluded.x,y=excluded.y,seen=excluded.seen",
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
      users: await all(
        db,
        "SELECT * FROM presence WHERE board=? AND seen>?",
        board,
        now() - 10000,
      ),
    });
  }
  if (route === "share") {
    if (u.role !== "owner") error("Forbidden", 403);
    const b = await body();
    if (!roles.slice(1).includes(b.role)) error("Invalid role");
    await run(
      db,
      "DELETE FROM invites WHERE code LIKE '_____________.%' AND code<?",
      String(now()),
    );
    const code = now() + 7 * 86400000 + "." + token();
    await run(db, "INSERT INTO invites VALUES(?,?,?)", code, board, b.role);
    return json({ code, url: url.origin + "/?invite=" + code });
  }
  if (route === "members") {
    return json({
      members: await all(
        db,
        "SELECT a.id,a.name,g.role FROM grants g JOIN accounts a ON g.account=a.id WHERE board=?",
        board,
      ),
    });
  }
  if (route === "comments") {
    if (method === "GET")
      return json({
        comments: await all(
          db,
          "SELECT * FROM comments WHERE board=? ORDER BY created",
          board,
        ),
      });
    if (u.role === "viewer") error("Forbidden", 403);
    const b = await body(),
      id = uid();
    if (typeof b.text !== "string" || !b.text.trim()) error("Comment required");
    await run(
      db,
      "INSERT INTO comments(id,board,object,account,name,text,parent,created) VALUES(?,?,?,?,?,?,?,?)",
      id,
      board,
      String(b.object || ""),
      u.id,
      u.name,
      String(b.text).slice(0, 4000),
      b.parent || null,
      now(),
    );
    const members = await all(
      db,
      "SELECT a.id,a.name FROM grants g JOIN accounts a ON a.id=g.account WHERE board=?",
      board,
    );
    for (const member of members)
      if (
        member.id !== u.id &&
        b.text.toLowerCase().includes("@" + member.name.toLowerCase())
      )
        await run(
          db,
          "INSERT INTO notifications(id,account,board,text,created) VALUES(?,?,?,?,?)",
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
    await run(
      db,
      "UPDATE comments SET resolved=? WHERE board=? AND id=?",
      b.resolved ? 1 : 0,
      board,
      route.split("/")[1],
    );
    return json({ ok: true });
  }
  if (route === "versions") {
    if (method === "GET")
      return json({
        versions: await all(
          db,
          "SELECT id,name,created FROM versions WHERE board=? ORDER BY created DESC",
          board,
        ),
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
    const version = await first(
      db,
      "SELECT * FROM versions WHERE board=? AND id=?",
      board,
      route.split("/")[1],
    );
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
    await run(
      db,
      "INSERT INTO jobs VALUES(?,?,?,?,?,?,?,?)",
      id,
      board,
      u.id,
      kind,
      "queued",
      0,
      null,
      now(),
    );
    const work = (async () => {
      try {
        await run(
          db,
          "UPDATE jobs SET status=?,progress=? WHERE id=?",
          "running",
          25,
          id,
        );
        const os = await objects(db, board),
          result = await (env.facilitate || facilitate)(
            env,
            kind,
            os,
            String(b.prompt || "").slice(0, 2000),
            b.ids,
          );
        await run(db, "UPDATE jobs SET progress=75 WHERE id=?", id);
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
              "INSERT INTO comments(id,board,object,account,name,text,created) VALUES(?,?,?,?,?,?,?)",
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
          "UPDATE jobs SET status=?,progress=?,result=? WHERE id=?",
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
          "UPDATE jobs SET status=?,result=? WHERE id=?",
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
    const j = await first(
      db,
      "SELECT * FROM jobs WHERE board=? AND id=?",
      board,
      route.split("/")[1],
    );
    if (!j) error("Job not found", 404);
    if (
      ["running", "queued"].includes(j.status) &&
      now() - j.created > 120000
    ) {
      await run(
        db,
        "UPDATE jobs SET status='failed',result=? WHERE id=? AND status IN ('running','queued')",
        JSON.stringify({
          error: "Worker interrupted. Review board changes before retrying.",
        }),
        j.id,
      );
      const latest = await first(
        db,
        "SELECT * FROM jobs WHERE board=? AND id=?",
        board,
        j.id,
      );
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
    `INSERT INTO quotas(bucket,period,hits) VALUES(?,?,1)
 ON CONFLICT(bucket) DO UPDATE SET period=excluded.period,
 hits=CASE WHEN quotas.period=excluded.period THEN quotas.hits+1 ELSE 1 END
 RETURNING hits`,
    await digest(period + ":" + key),
    period,
  );
  if (row.hits > max) error("Please retry later", 429);
  if (row.hits === 1)
    await run(db, "DELETE FROM quotas WHERE period<?", period - 1);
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
