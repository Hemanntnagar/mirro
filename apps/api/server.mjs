import { deltaEncoder } from "./delta.mjs";
import Fastify from "fastify";
import { readFile } from "node:fs/promises";
import { Registry, Histogram, collectDefaultMetrics } from "prom-client";
import { health } from "@mirro/contracts";
import { handle } from "../../src/core.js";
import { dispatch } from "../../scripts/facilitator.mjs";
import config from "../../vercel.json" with { type: "json" };

const {
  DATABASE_URL,
  PORT,
  HOST,
  PUBLIC_ORIGIN,
  EVAL_ENABLED,
  OPENAI_API_KEY,
  OPENAI_MODEL,
} = process.env;
const DB = DATABASE_URL
  ? await (await import("./store.mjs")).connect()
  : (await import("../../scripts/sqlite.mjs")).DB;
const encodeDelta = deltaEncoder(process.env.REDIS_URL);
const generate = process.env.REDIS_URL
  ? await (await import("./queue.mjs")).producer()
  : dispatch;
const live = process.env.LIVE_PORT
  ? await (await import("./live.mjs")).startLive(DB, PUBLIC_ORIGIN)
  : null;
const app = Fastify({
  trustProxy: process.env.TRUST_PROXY === "1" ? 1 : false,
  bodyLimit: 2097152,
  exposeHeadRoutes: false,
});
const registry = new Registry();
collectDefaultMetrics({ register: registry });
const latency = new Histogram({
  name: "mirro_http_seconds",
  help: "Request duration",
  labelNames: ["status"],
  registers: [registry],
});
app.addHook("onResponse", async (_, reply) => {
  latency.observe(
    { status: String(reply.statusCode) },
    reply.elapsedTime / 1000,
  );
});
app.get("/metrics", async (_, reply) =>
  reply.type(registry.contentType).send(await registry.metrics()),
);
const headers = Object.fromEntries(
  config.headers[0].headers.map((h) => [h.key, h.value]),
);
app.addHook("onRequest", async (_, reply) => {
  reply.headers(headers);
});
app.removeAllContentTypeParsers();
app.addContentTypeParser("*", { parseAs: "buffer" }, (_, body, done) =>
  done(null, body),
);
app.setErrorHandler((e, _, reply) =>
  reply.code(e.statusCode === 413 ? 413 : 500).send({
    error: e.statusCode === 413 ? "Request too large" : "Internal server error",
  }),
);
app.all("/api/*", async (req, reply) => {
  const url = new URL((PUBLIC_ORIGIN || "http://" + req.host) + req.raw.url);
  const response = await handle(
    new Request(url, {
      method: req.method,
      headers: req.headers,
      body: req.body?.length ? req.body : undefined,
    }),
    {
      DB,
      clientIP: req.ip,
      facilitate: generate,
      EVAL_ENABLED,
      OPENAI_API_KEY,
      OPENAI_MODEL,
    },
    {
      waitUntil(p) {
        p.catch(() => app.log.error("Background job failed"));
      },
    },
  );
  let data = Buffer.from(await response.arrayBuffer());
  if (
    response.ok &&
    req.method === "GET" &&
    url.pathname.endsWith("/sync") &&
    url.searchParams.get("format") === "yjs"
  ) {
    const result = JSON.parse(data.toString());
    if (result.updates?.length)
      data = Buffer.from(
        JSON.stringify({
          cursor: result.cursor,
          delta: await encodeDelta(result.updates),
        }),
      );
  }
  if (response.ok && ["/api/health", "/api/ready"].includes(url.pathname))
    health.parse(JSON.parse(data.toString()));
  return reply
    .code(response.status)
    .headers(Object.fromEntries(response.headers))
    .send(data);
});
app.get("/*", async (req, reply) => {
  const path = req.url.split("?")[0];
  const file =
    path === "/app.js"
      ? "app.js"
      : path === "/styles.css"
        ? "styles.css"
        : "index.html";
  return reply
    .type(
      file === "app.js"
        ? "text/javascript"
        : file === "styles.css"
          ? "text/css"
          : "text/html; charset=utf-8",
    )
    .send(await readFile(new URL("../../public/" + file, import.meta.url)));
});
await app.listen({ port: Number(PORT || 3000), host: HOST || "127.0.0.1" });
console.log("Mirro ready");
process.once("SIGTERM", async () => {
  await app.close();
  await live?.destroy();
  process.exit(0);
});
