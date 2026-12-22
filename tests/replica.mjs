import { encodeDelta } from "../apps/api/delta.mjs";
import { replica } from "../apps/web/replica.ts";
import assert from "node:assert/strict";
import test from "node:test";
test("concurrent edits converge across reversed delivery, duplicates, deletion and log rotation", () => {
  const a = encodeDelta([
    {
      id: "note",
      op: "a",
      stamp: "10:a:a",
      patch: { x: 1, y: 2, text: "first" },
    },
  ]);
  const b = encodeDelta([
    {
      id: "note",
      op: "b",
      stamp: "10:b:b",
      patch: { x: 3, text: "second", deleted: true },
    },
  ]);
  const results = [
    [a, b, a],
    [b, a, b],
  ].map((order) => {
    const client = replica();
    const objects = new Map();
    for (const update of order) client.apply(update, objects);
    client.reset();
    client.apply(a, objects);
    return objects.get("note");
  });
  assert.deepEqual(results[0], results[1]);
  assert.deepEqual(results[0], {
    id: "note",
    x: 3,
    y: 2,
    text: "second",
    deleted: true,
    _stamps: { x: "10:b:b", y: "10:a:a", text: "10:b:b", deleted: "10:b:b" },
  });
});

test(
  "authorized delta encodings are reused for identical event ranges",
  { skip: !process.env.REDIS_URL },
  async () => {
    const { deltaEncoder } = await import("../apps/api/delta.mjs");
    const encode = deltaEncoder(process.env.REDIS_URL);
    const update = { id: "note", op: "a", stamp: "10:a:a", patch: { x: 1 } };
    await new Promise((resolve) => setTimeout(resolve, 200));
    const first = await encode([update]);
    assert.equal(await encode([update]), first);
    assert.notEqual(await encode([{ ...update, patch: { x: 2 } }]), first);
  },
);
