import { ipAddress, waitUntil } from "@vercel/functions";
import { connect } from "../src/postgres.js";
import { handle } from "../src/core.js";
export default {
  async fetch(request) {
    if (new URL(request.url).pathname === "/api/health")
      return Response.json(
        { ok: true },
        { headers: { "Cache-Control": "no-store" } },
      );
    let DB;
    try {
      DB = await connect();
    } catch {
      console.error("Database unavailable");
      return Response.json(
        { error: "Service unavailable" },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }
    return handle(
      request,
      {
        DB,
        clientIP: ipAddress(request),
        EVAL_ENABLED:
          process.env.VERCEL_ENV === "production"
            ? "false"
            : process.env.EVAL_ENABLED,
        OPENAI_API_KEY: process.env.OPENAI_API_KEY,
        OPENAI_MODEL: process.env.OPENAI_MODEL,
      },
      { waitUntil },
    );
  },
};
