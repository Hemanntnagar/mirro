import assert from "node:assert/strict";
const base = process.env.BASE_URL;
assert(base, "Set BASE_URL to an evaluation deployment");
async function call(
  path,
  token,
  data,
  method = data ? "POST" : "GET",
  expected,
) {
  const response = await fetch(base + "/api/" + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: JSON.stringify(data),
  });
  assert(
    expected ? response.status === expected : response.ok,
    method + " " + path + " returned " + response.status,
  );
  return response.json();
}
const { board_id, owner_token, editor_token, commenter_token, viewer_token } =
  await call("eval/session", null, {});
for (const value of [
  board_id,
  owner_token,
  editor_token,
  commenter_token,
  viewer_token,
])
  assert(value);
const path = "boards/" + board_id + "/";
const create = (text, i) => ({
  type: "sticky",
  text,
  x: i * 180,
  y: 0,
  w: 160,
  h: 140,
});
const ids = await Promise.all(
  ["Improve latency", "Fix slow API", "Review UI", "Improve navigation"].map(
    async (text, i) =>
      (
        await call(
          path + "objects",
          i % 2 ? owner_token : editor_token,
          create(text, i),
        )
      ).id,
  ),
);
await call(path + "objects/" + ids[0], editor_token, { x: 25 }, "PATCH");
for (const token of [commenter_token, viewer_token])
  await call(path + "objects", token, create("Denied", 0), "POST", 403);
const read = async () => (await call(path + "objects", viewer_token)).objects;
assert.equal((await read()).find((o) => o.id === ids[0]).x, 25);
console.log(
  "Session, concurrent writes, patch, viewer read and role checks passed",
);
for (const kind of ["cluster", "diagram", "summary", "critique"]) {
  const { id } = await call(path + "ai", owner_token, {
    kind,
    ...(kind === "cluster" ? { ids } : {}),
    prompt:
      kind === "diagram" ? "Draw the architecture of a URL shortener" : "",
  });
  let job;
  for (let i = 0; i < 50; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    job = await call(path + "ai/" + id, owner_token);
    if (["done", "failed"].includes(job.status)) break;
  }
  assert.equal(job.status, "done", kind);
  const objects = await read();
  console.log(kind, job.result.provider, job.result.edits.length, "edits");
  if (kind === "cluster")
    assert(objects.some((o) => o.type === "frame" && o.text));
  if (kind === "diagram")
    assert(objects.some((o) => o.type === "connector" && o.from && o.to));
  if (kind === "summary")
    assert(objects.some((o) => o.type === "text" && /action/i.test(o.text)));
  if (kind === "critique") assert(job.result.comments?.length);
}
