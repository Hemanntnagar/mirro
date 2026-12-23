import test from "node:test";
import assert from "node:assert/strict";
import { draft, facilitate } from "../src/ai.js";
const note = {
  id: "note",
  type: "sticky",
  x: 1,
  y: 2,
  w: 80,
  h: 40,
  text: "Improve latency",
};
test("cluster includes only selected notes and preserves content", () => {
  const { edits } = draft("cluster", [note, { ...note, id: "other" }], "", [
    "note",
  ]);
  assert.equal(edits.length, 2);
  assert.equal(edits[0].text, "Performance");
  assert.equal(edits[1].id, note.id);
  assert.equal(edits[1].text, undefined);
});
test("local diagrams connect existing nodes and support review", () => {
  for (const prompt of [
    "URL shortener",
    "Service",
    "Browser → Server → Database",
  ]) {
    const { edits } = draft("diagram", [], prompt);
    const ids = new Set(
      edits.filter((x) => x.type === "rect").map((x) => x.id),
    );
    assert.ok(ids.size > 1);
    for (const edge of edits.filter((x) => x.type === "connector"))
      assert.ok(ids.has(edge.from) && ids.has(edge.to));
    const { comments } = draft("critique", edits);
    assert.ok(comments.length && comments.every((c) => ids.has(c.object)));
  }
});
test("provider boundary limits context, remaps IDs and falls back for incomplete responses", async (t) => {
  let result, request;
  t.mock.method(globalThis, "fetch", async (_, opts) => {
    request = JSON.parse(opts.body);
    return Response.json({
      choices: [{ message: { content: JSON.stringify(result) } }],
    });
  });
  const run = (kind) =>
    facilitate(
      { OPENAI_API_KEY: crypto.randomUUID() },
      kind,
      [{ ...note, text: "x".repeat(800) }],
      "",
      ["note"],
    );
  result = { summary: "Review", edits: [] };
  assert.equal((await run("summary")).edits[0].text, "Review");
  assert.equal(
    JSON.parse(request.messages[1].content).objects[0].text.length,
    400,
  );
  assert.match((await run("diagram")).provider, /local/);
  result.comments = [
    { object: "note", text: "Hello" },
    { object: "other", text: "Skip" },
  ];
  assert.equal((await run("critique")).comments.length, 1);
  result.edits = [
    { type: "rect", id: "a" },
    { type: "rect", id: "b" },
    { type: "connector", from: "a", to: "b" },
  ];
  const { edits } = await run("diagram");
  assert.notEqual(edits[0].id, "a");
  assert.equal(edits[2].from, edits[0].id);
  result.edits = [
    { type: "frame" },
    { id: "note", text: "replacement", deleted: true, x: 1, y: 2 },
  ];
  assert.deepEqual((await run("cluster")).edits[1], { id: "note", x: 1, y: 2 });
});
test("retro suggestions distinguish completed work and critique specific components", () => {
  const notes = [
    "Shipped dark mode",
    "Rotate review buddies",
    "Block out focus time",
  ].map((text, i) => ({ ...note, text, id: String(i) }));
  const actions = draft("summary", notes).summary.split("Action items")[1];
  assert.doesNotMatch(actions, /Shipped/);
  assert.match(actions, /Rotate review buddies/);
  const frames = draft("cluster", notes).edits.filter(
    (o) => o.type === "frame",
  );
  assert.equal(frames.length, 3);
  const result = draft("critique", [{ ...note, type: "rect", text: "Redis" }]);
  assert.match(result.comments[0].text, /cache misses/);
});

test("recaps separate decisions, problems and solutions without inventing outcomes", () => {
  const notes = ["We agreed to ship", "Slow login", "Proposed workaround"].map(
    (text) => ({ ...note, text }),
  );
  const { summary } = draft("summary", notes);
  assert.match(
    summary,
    /Decisions\n• We agreed to ship\n\nProblems\n• Slow login\n\nSolutions\n• Proposed workaround/,
  );
  assert.match(draft("summary", []).summary, /Decisions\nNone recorded/);
  assert.equal(
    draft("critique", [{ ...note, type: "ellipse" }]).comments[0].object,
    note.id,
  );
});
