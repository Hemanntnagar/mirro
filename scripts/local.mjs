import { dispatch } from "./facilitator.mjs";
import { DB } from "./sqlite.mjs";
import fs from "node:fs";
import http from "node:http";
import { handle } from "../src/core.js";
import config from "../vercel.json" with { type: "json" };
const headers = Object.fromEntries(
  config.headers[0].headers.map((h) => [h.key, h.value]),
);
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
