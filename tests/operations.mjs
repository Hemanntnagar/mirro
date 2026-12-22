import test from "node:test";
import assert from "node:assert/strict";
import { operations } from "../apps/api/operations.mjs";
import { sqliteStatements } from "../src/sqlite-statements.js";

test("every shared operation has a Drizzle builder and matching arguments", () => {
  const portable = Object.keys(sqliteStatements).filter(
    (name) => !["appendEvent", "appendCell"].includes(name),
  );
  assert.deepEqual(Object.keys(operations).sort(), portable.sort());
  for (const name of portable) {
    const count = sqliteStatements[name].split("?").length - 1;
    const tokens = ["sessionUser", "boardUser", "logout"].includes(name)
      ? 2
      : 0;
    assert.equal(operations[name].length - 1 + tokens, count, name);
  }
});
