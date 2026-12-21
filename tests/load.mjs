import assert from "node:assert/strict";
const base =
  "http://127.0.0.1:" + Number(process.env.LOAD_PORT || 38761) + "/api/";
async function call(path, token, data) {
  const response = await fetch(base + path, {
    method: data ? "POST" : "GET",
    headers: token ? { Authorization: "Bearer " + token } : {},
    body: JSON.stringify(data),
  });
  assert.ok(response.ok, String(response.status));
  return response.json();
}
function report(name, times) {
  times.sort((a, b) => a - b);
  const percentile = (q) => times[Math.ceil(q * times.length) - 1].toFixed(2);
  console.log(
    name,
    times.length,
    "median",
    percentile(0.5),
    "p95",
    percentile(0.95),
    "ms",
  );
}
const seeds = [],
  reads = [],
  polls = [];
for (let round = 0; round < 6; round++) {
  const { board_id, owner_token: t } = await call("eval/session", null, {});
  const path = "boards/" + board_id + "/";
  const start = performance.now();
  for (let i = 0; i < 2000; i += 50)
    await call(path + "sync", t, {
      edits: Array.from({ length: 50 }, (_, j) => ({
        id: "bulk-" + (i + j),
        op: "bulk-" + (i + j),
        clock: Date.now() * 1000 + j,
        patch: {
          type: "rect",
          x: i + j,
          y: j,
          w: 100,
          h: 50,
          text: "Object " + (i + j),
          deleted: false,
        },
      })),
    });
  if (round) seeds.push(performance.now() - start);
  for (let i = 0; i < 10; i++) {
    const then = performance.now();
    const data = await call(path + "objects", t);
    if (round) reads.push(performance.now() - then);
    assert.equal(data.objects.length, 2000);
    assert.equal(
      data.objects.find((o) => o.id === "bulk-1999").text,
      "Object 1999",
    );
  }
  const { cursor } = await call(path + "sync", t);
  await Promise.all(
    Array.from({ length: 10 }, async () => {
      for (let i = 0; i < 50; i++) {
        const then = performance.now();
        assert.deepEqual(
          (await call(path + "sync?since=" + cursor, t)).updates,
          [],
        );
        if (round) polls.push(performance.now() - then);
      }
    }),
  );
}
report("seed", seeds);
report("read", reads);
report("poll", polls);
