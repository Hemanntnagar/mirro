import { expect, test } from "vitest";
import { generation, operation } from "./index.ts";

test("field updates preserve false, zero and deletions", () => {
  const op = {
    id: "note",
    patch: { deleted: false, x: 0, group: null },
    stamp: "1:a",
    op: "a",
  };
  expect(operation.parse(op)).toEqual(op);
  expect(operation.safeParse({ ...op, patch: [] }).success).toBe(false);
});

test("worker payloads enforce the API prompt limit", () => {
  expect(generation.safeParse(["cluster", [], "", null]).success).toBe(true);
  expect(
    generation.safeParse(["cluster", [], "x".repeat(2001), []]).success,
  ).toBe(false);
});
