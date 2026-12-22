import assert from "node:assert/strict";
import { handle } from "../src/core.js";
import { connect, pool } from "../src/postgres.js";
import { connect as migrated } from "../apps/api/store.mjs";

if (!process.env.MIRRO_TEST_POSTGRES || !process.env.BETTER_AUTH_SECRET)
  throw Error("Requires the disposable PostgreSQL suite");
const previous = { ...(await connect()), auth: undefined };
const current = await migrated();
async function call(db, path, data, token) {
  const response = await handle(
    new Request("http://localhost/api/" + path, {
      method: data ? "POST" : "GET",
      headers: {
        "content-type": "application/json",
        ...(token ? { authorization: "Bearer " + token } : {}),
      },
      body: JSON.stringify(data),
    }),
    { DB: db, clientIP: "migration-test" },
    {},
  );
  return { status: response.status, ...(await response.json()) };
}
const credentials = {
  email: crypto.randomUUID() + "@example.org",
  password: crypto.randomUUID(),
};
const old = await call(previous, "auth/register", credentials);
assert.equal(old.status, 201);
const board = await call(
  previous,
  "boards",
  { name: "Original board" },
  old.token,
);
const account = async () =>
  (
    await pool.query(
      'SELECT a.password AS revision,c.password AS credential FROM accounts a LEFT JOIN mirro_auth_account c ON c."userId"=a.id WHERE a.id=$1',
      [old.user.id],
    )
  ).rows[0];
const before = await account();
assert.match(before.revision, /^v2-/);
assert.equal(
  (
    await call(current, "auth/login", {
      ...credentials,
      password: "wrong password",
    })
  ).status,
  401,
);
assert.deepEqual(await account(), before);
const upgraded = await call(current, "auth/login", credentials);
assert.equal(upgraded.status, 200);
assert.deepEqual(upgraded.user, old.user);
assert.equal(
  (await call(current, "boards/" + board.id, undefined, upgraded.token)).role,
  "owner",
);
const after = await account();
assert.match(after.revision, /^ba:/);
assert.ok(after.credential);
const proof = await call(
  current,
  "auth/recovery-code",
  { password: credentials.password },
  upgraded.token,
);
assert.equal(proof.status, 200);
const resets = await Promise.all(
  [0, 1].map(() =>
    call(current, "auth/recover", {
      password: crypto.randomUUID(),
      code: proof.code,
    }),
  ),
);
assert.deepEqual(resets.map((r) => r.status).sort(), [200, 401]);
for (const token of [old.token, upgraded.token])
  assert.equal((await call(current, "me", undefined, token)).status, 401);
assert.equal((await call(current, "auth/login", credentials)).status, 401);
console.log(
  "Legacy login migration, ownership, single-use recovery and session revocation passed",
);
