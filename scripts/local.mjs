import { dispatch } from "./facilitator.mjs";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import http from "node:http";
import { handle } from "../src/core.js";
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
const DB = {
  prepare(sql) {
    return {
      bind(...params) {
        return {
          async first() {
            return sqlite.prepare(sql).get(...params) || null;
          },
          async all() {
            return { results: sqlite.prepare(sql).all(...params) };
          },
          async run() {
            return sqlite.prepare(sql).run(...params);
          },
          execute() {
            const s = sqlite.prepare(sql);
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
  DB,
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
      let chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const body = Buffer.concat(chunks);
      response = await handle(
        new Request(url, {
          method: req.method,
          headers: req.headers,
          ...(body.length ? { body } : {}),
        }),
        env,
        {
          waitUntil(p) {
            p.catch(console.error);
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
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch (e) {
    res.writeHead(500);
    res.end("Error");
  }
});
server.listen(Number(process.env.PORT || 3000), "0.0.0.0", () =>
  console.log("Mirro ready on port " + (process.env.PORT || 3000)),
);
