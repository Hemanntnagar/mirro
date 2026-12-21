import { dispatch } from "./facilitator.mjs";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import http from "node:http";
import { handle } from "../src/core.js";
import config from "../vercel.json" with { type: "json" };
const headers = Object.fromEntries(
  config.headers[0].headers.map((h) => [h.key, h.value]),
);
const sqlite = new DatabaseSync(process.env.DB_FILE || "mirro.sqlite");
sqlite.exec("PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;");
if (
  !sqlite.prepare("SELECT name FROM sqlite_master WHERE name='accounts'").get()
)
  sqlite.exec(
    fs.readFileSync(
      new URL("../drizzle/0000_initial.sql", import.meta.url),
      "utf8",
    ),
  );
sqlite.exec(
  fs.readFileSync(
    new URL("../drizzle/0001_indexes.sql", import.meta.url),
    "utf8",
  ),
);
sqlite.exec(
  fs.readFileSync(
    new URL("../drizzle/0002_limits.sql", import.meta.url),
    "utf8",
  ),
);
sqlite.exec(
  "CREATE INDEX IF NOT EXISTS cells_list ON cells(board,object,field,value)",
);
const statements = new Map();
function prepare(sql) {
  if (!statements.has(sql)) statements.set(sql, sqlite.prepare(sql));
  return statements.get(sql);
}
const DB = {
  append(board, actor, ops) {
    const event = prepare(
      "INSERT OR IGNORE INTO events(board,op,payload,created) VALUES(?,?,?,?)",
    );
    const cell = prepare(
      "INSERT INTO cells(board,object,field,value,stamp) VALUES(?,?,?,?,?) ON CONFLICT(board,object,field) DO UPDATE SET value=excluded.value,stamp=excluded.stamp WHERE excluded.stamp>cells.stamp",
    );
    sqlite.exec("BEGIN");
    try {
      for (const op of ops) {
        if (
          !event.run(
            board,
            board + ":" + actor + ":" + op.op,
            JSON.stringify(op),
            Date.now(),
          ).changes
        )
          continue;
        for (const [key, value] of Object.entries(op.patch))
          cell.run(board, op.id, key, JSON.stringify(value), op.stamp);
      }
      sqlite.exec("COMMIT");
    } catch (e) {
      sqlite.exec("ROLLBACK");
      throw e;
    }
  },
  objectList(board) {
    // Stored fields are JSON scalars. Build one result instead of decoding every row separately.
    const row =
      prepare(`SELECT '[' || coalesce(group_concat(item), '') || ']' AS data FROM (
      SELECT '{"id":'||json_quote(object)||','||group_concat(json_quote(field)||':'||value)||'}' AS item
      FROM cells WHERE board=? GROUP BY object HAVING max(field='deleted' AND value='true')=0
    )`).get(board);
    return row.data;
  },
  prepare(sql) {
    return {
      bind(...params) {
        return {
          async first() {
            return prepare(sql).get(...params) || null;
          },
          async all() {
            return { results: prepare(sql).all(...params) };
          },
          async run() {
            return prepare(sql).run(...params);
          },
          execute() {
            const s = prepare(sql);
            return /^\s*(SELECT|WITH|PRAGMA)/i.test(sql)
              ? { results: s.all(...params) }
              : s.run(...params);
          },
        };
      },
    };
  },
  async batch(stmts) {
    sqlite.exec("BEGIN");
    try {
      const r = stmts.map((s) => s.execute());
      sqlite.exec("COMMIT");
      return r;
    } catch (e) {
      sqlite.exec("ROLLBACK");
      throw e;
    }
  },
};
const env = {
  DB:
    process.env.MIRRO_TEST_POSTGRES === "1" &&
    process.env.DB_FILE === ":memory:"
      ? await (await import("../src/postgres.js")).connect()
      : DB,
  facilitate: dispatch,
  EVAL_ENABLED: process.env.EVAL_ENABLED || "false",
  OPENAI_API_KEY: process.env.OPENAI_API_KEY,
  OPENAI_MODEL: process.env.OPENAI_MODEL,
};
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://" + req.headers.host);
    let response;
    if (url.pathname.startsWith("/api/")) {
      let chunks = [],
        size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 2097152) {
          res.writeHead(413, {
            ...headers,
            "Content-Type": "application/json",
          });
          res.end(JSON.stringify({ error: "Request too large" }));
          return;
        }
        chunks.push(chunk);
      }
      const body = Buffer.concat(chunks);
      response = await handle(
        new Request(url, {
          method: req.method,
          headers: Object.entries(req.headers).map(([k, v]) => [k, String(v)]),
          ...(body.length ? { body } : {}),
        }),
        { ...env, clientIP: req.socket.remoteAddress },
        {
          waitUntil(p) {
            p.catch(() => console.error("Background job failed"));
          },
        },
      );
    } else {
      const f =
        url.pathname === "/styles.css"
          ? "styles.css"
          : url.pathname === "/app.js"
            ? "app.js"
            : "index.html";
      response = new Response(
        fs.readFileSync(new URL("../public/" + f, import.meta.url)),
        {
          headers: {
            "content-type": f.endsWith(".css")
              ? "text/css"
              : f.endsWith(".js")
                ? "text/javascript"
                : "text/html",
          },
        },
      );
    }
    res.writeHead(response.status, {
      ...headers,
      ...Object.fromEntries(response.headers),
    });
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch (e) {
    res.writeHead(500);
    res.end("Error");
  }
});
server.listen(
  Number(process.env.PORT || 3000),
  process.env.HOST || "127.0.0.1",
  () => console.log("Mirro ready on port " + (process.env.PORT || 3000)),
);
process.once("SIGTERM", () => server.close(() => process.exit(0)));
