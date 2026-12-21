import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
const port = 38920;
const base = process.env.BASE_URL || "http://localhost:" + port;
if (!process.env.BASE_URL) {
  const server = spawn(process.execPath, ["scripts/local.mjs"], {
    env: {
      ...process.env,
      PORT: String(port),
      DB_FILE: ":memory:",
      EVAL_ENABLED: "true",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  await new Promise((resolve, reject) => {
    server.stdout.on("data", (x) => {
      if (x.toString().includes("ready")) resolve();
    });
    server.on("exit", reject);
  });
  globalThis.localServer = server;
}
const call = async (path, method = "GET", token, body) => {
  const r = await fetch(base + "/api/" + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  return { status: r.status, data: await r.json() };
};
test("roles, simultaneous independent edits, offline conflict merge, history, AI and comments", async () => {
  try {
    const ev = await call("eval/session", "POST");
    assert.equal(ev.status, 201);
    const {
        board_id,
        owner_token,
        editor_token,
        commenter_token,
        viewer_token,
      } = ev.data,
      b = "boards/" + board_id;
    const created = await call(b + "/objects", "POST", owner_token, {
      type: "sticky",
      x: 1,
      y: 2,
      w: 100,
      h: 100,
      text: "Speed",
    });
    assert.equal(created.status, 201);
    const id = created.data.id;
    assert.equal(
      (await call(b + "/objects", "POST", viewer_token, { type: "rect" }))
        .status,
      403,
    );
    assert.equal(
      (
        await call(b + "/objects/" + id, "PATCH", commenter_token, {
          text: "no",
        })
      ).status,
      403,
    );
    await Promise.all([
      call(b + "/objects/" + id, "PATCH", owner_token, { x: 100 }),
      call(b + "/objects/" + id, "PATCH", editor_token, {
        text: "Performance",
      }),
    ]);
    const data = (await call(b + "/objects", "GET", viewer_token)).data.objects;
    assert.equal(data[0].x, 100);
    assert.equal(data[0].text, "Performance");
    const initial = (await call(b + "/sync?since=0", "GET", editor_token)).data;
    const clock = Date.now() * 1000;
    await Promise.all([
      call(b + "/sync", "POST", owner_token, {
        edits: [{ id, op: "offline-a", clock: clock + 1, patch: { y: 33 } }],
      }),
      call(b + "/sync", "POST", editor_token, {
        edits: [{ id, op: "offline-b", clock: clock + 2, patch: { w: 200 } }],
      }),
    ]);
    const changes = (
      await call(b + "/sync?since=" + initial.cursor, "GET", viewer_token)
    ).data;
    assert.equal(changes.updates.length, 2);
    const v = await call(b + "/versions", "POST", owner_token, {
      name: "Save",
    });
    assert.equal(v.status, 200);
    await call(b + "/objects/" + id, "PATCH", owner_token, { text: "Changed" });
    await new Promise((r) => setTimeout(r, 4));
    await call(b + "/versions/" + v.data.id, "POST", owner_token, {});
    assert.equal(
      (await call(b + "/objects", "GET", viewer_token)).data.objects[0].text,
      "Performance",
    );
    assert.equal(
      (
        await call(b + "/comments", "POST", commenter_token, {
          object: id,
          text: "@Owner review this",
        })
      ).status,
      201,
    );
    assert.equal(
      (await call("notifications", "GET", owner_token)).data.notifications
        .length,
      1,
    );
    assert.equal(
      (
        await call(b + "/comments", "POST", viewer_token, {
          object: id,
          text: "no",
        })
      ).status,
      403,
    );
    const job = await call(b + "/ai", "POST", owner_token, {
      kind: "diagram",
      prompt: "URL shortener",
    });
    assert.equal(job.status, 202);
    let j;
    for (let i = 0; i < 30; i++) {
      j = (await call(b + "/ai/" + job.data.id, "GET", owner_token)).data;
      if (j.status === "done") break;
      await new Promise((r) => setTimeout(r, 30));
    }
    assert.equal(j.status, "done");
    assert.ok(
      (await call(b + "/objects", "GET", viewer_token)).data.objects.some(
        (o) => o.type === "connector",
      ),
    );
    await call(b + "/sync", "POST", owner_token, {
      edits: j.result.before.map((e, i) => ({
        ...e,
        clock: Date.now() * 1000 + i,
        op: "undo-" + i,
      })),
    });
    assert.equal(
      (await call(b + "/objects", "GET", viewer_token)).data.objects.length,
      1,
    );
    const invite = (
      await call(b + "/share", "POST", owner_token, { role: "editor" })
    ).data;
    const guests = await Promise.all(
      Array.from({ length: 10 }, async (_, i) => {
        const { token } = (
          await call("auth/guest", "POST", null, { name: "Guest " + i })
        ).data;
        assert.equal(
          (await call("invite/" + invite.code, "POST", token, {})).status,
          200,
        );
        return token;
      }),
    );
    await Promise.all(
      guests.map(async (t, i) =>
        assert.equal(
          (
            await call(b + "/objects", "POST", t, {
              type: "sticky",
              text: "Writer " + i,
            })
          ).status,
          201,
        ),
      ),
    );
    const written = (await call(b + "/objects", "GET", owner_token)).data
      .objects;
    assert.equal(new Set(written.map((o) => o.text)).size, 11);
    for (const kind of ["cluster", "summary", "critique"]) {
      const job = await call(b + "/ai", "POST", owner_token, {
        kind,
        ids: [id],
      });
      let result;
      for (let i = 0; i < 50; i++) {
        result = (await call(b + "/ai/" + job.data.id, "GET", owner_token))
          .data;
        if (result.status === "done") break;
        await new Promise((r) => setTimeout(r, 100));
      }
      assert.equal(result.status, "done");
      if (kind === "cluster")
        assert.equal(result.result.edits.filter((e) => e.id === id).length, 1);
      if (kind === "summary") assert.match(result.result.summary, /action/i);
    }
    await call(b + "/versions/" + v.data.id, "POST", owner_token, {});
    const count = 2000;
    const start = Date.now();
    for (let i = 0; i < count; i += 50) {
      const edits = Array.from({ length: 50 }, (_, j) => ({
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
      }));
      const r = await call(b + "/sync", "POST", editor_token, { edits });
      assert.equal(r.status, 200);
    }
    const t = performance.now(),
      loaded = await call(b + "/objects", "GET", viewer_token),
      ms = performance.now() - t;
    assert.equal(loaded.data.objects.length, 2001);
    assert.ok(ms < 2000);
    console.log(
      "2000-object API load ms:",
      Math.round(ms),
      "seed ms:",
      Date.now() - start,
    );
  } finally {
    globalThis.localServer?.kill();
  }
});
