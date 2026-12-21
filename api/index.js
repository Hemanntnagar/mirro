import { waitUntil } from "@vercel/functions";
import { connect } from "../src/postgres.js";
import { handle } from "../src/core.js";
export default {
  async fetch(request) {
    const DB = await connect();
    return handle(
      request,
      {
        DB,
        EVAL_ENABLED: process.env.EVAL_ENABLED,
        OPENAI_API_KEY: process.env.OPENAI_API_KEY,
        OPENAI_MODEL: process.env.OPENAI_MODEL,
      },
      { waitUntil },
    );
  },
};
