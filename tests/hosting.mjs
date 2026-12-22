import assert from "node:assert/strict";
import app from "../api/index.js";
const request = (path, method = "GET") =>
  app.fetch(
    new Request("https://mirro.test/api/" + path, {
      method,
      headers: { Origin: "https://mirro.test", "X-Mirro-Session": "browser" },
    }),
  );
assert.equal((await request("health")).status, 200);
assert.equal((await request("ready")).status, 200);
process.env.EVAL_ENABLED = "true";
assert.equal((await request("eval/session", "POST")).status, 201);
process.env.EVAL_ENABLED = "false";
assert.equal((await request("eval/session", "POST")).status, 404);
const guest = await request("auth/guest", "POST");
assert.equal(guest.status, 200);
assert.match(
  guest.headers.get("set-cookie"),
  /HttpOnly; SameSite=Strict; Secure/,
);
assert.match((await guest.json()).token, /^browser\./);
console.log("Local Vercel handler, evaluation gate and secure cookie passed");
