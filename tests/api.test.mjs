import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
const port = process.env.MIRRO_TEST_POSTGRES === "1" ? 38921 : 38920;
const base = process.env.BASE_URL || "http://localhost:" + port;
if (!process.env.BASE_URL) {
  const server = spawn(
    process.execPath,
    [process.env.MIRRO_SERVER || "scripts/local.mjs"],
    {
      env: {
        ...process.env,
        OPENAI_API_KEY: "",
        PORT: String(port),
        DB_FILE: ":memory:",
        EVAL_ENABLED: "true",
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  await new Promise((resolve, reject) => {
    server.stderr.pipe(process.stderr);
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
    for (const path of ["health", "ready"])
      assert.equal((await call(path)).status, 200);
    if (
      process.env.MIRRO_CANVAS ||
      (process.env.MIRRO_SERVER &&
        process.env.DATABASE_URL &&
        process.env.BETTER_AUTH_SECRET)
    )
      assert.match(owner_token, /^\d{13}\.ba\./);
    const browserGuest = await fetch(base + "/api/auth/guest", {
      method: "POST",
      headers: { "X-Mirro-Session": "browser", Origin: new URL(base).origin },
    });
    assert.equal(browserGuest.status, 200);
    assert.match(
      browserGuest.headers.get("set-cookie"),
      /HttpOnly; SameSite=Strict/,
    );
    assert.match((await browserGuest.json()).token, /^browser\./);
    const guest = (await call("auth/guest", "POST", null, {})).data;
    const owned = (await call("boards", "POST", guest.token, {})).data.id;
    const signup = {
      email: crypto.randomUUID() + "@example.org",
      password: crypto.randomUUID(),
      keepGuest: true,
    };
    const upgraded = await call("auth/register", "POST", guest.token, signup);
    assert.equal(upgraded.status, 201);
    assert.equal(upgraded.data.user.id, guest.user.id);
    assert.equal((await call("me", "GET", guest.token)).status, 401);
    const code = (
      await call("auth/recovery-code", "POST", upgraded.data.token, {
        password: signup.password,
      })
    ).data.code;
    const reset = { code, password: crypto.randomUUID() };
    assert.equal((await call("auth/recover", "POST", null, reset)).status, 200);
    assert.equal((await call("auth/recover", "POST", null, reset)).status, 401);
    assert.equal((await call("me", "GET", upgraded.data.token)).status, 401);
    const restored = await call("auth/login", "POST", null, {
      email: signup.email,
      password: reset.password,
    });
    assert.equal(
      (await call("boards/" + owned, "GET", restored.data.token)).data.role,
      "owner",
    );
    const credentials = {
      email: crypto.randomUUID() + "@example.org",
      password: crypto.randomUUID(),
    };
    const account = await call("auth/register", "POST", null, credentials);
    assert.equal(account.status, 201);
    assert.equal((await call(b, "GET", account.data.token)).status, 403);
    assert.equal(
      (await call("auth/register", "POST", null, credentials)).status,
      409,
    );
    assert.equal(
      (
        await call("auth/login", "POST", null, {
          ...credentials,
          password: "wrong",
        })
      ).status,
      401,
    );
    const login = await call("auth/login", "POST", null, {
      ...credentials,
      email: " " + credentials.email.toUpperCase() + " ",
    });
    assert.equal(login.status, 200);
    assert.equal(
      (await call("me", "GET", login.data.token)).data.id,
      account.data.user.id,
    );
    assert.equal(
      (await call("auth/logout", "POST", login.data.token)).status,
      200,
    );
    assert.equal((await call("me", "GET", login.data.token)).status, 401);
    assert.equal(
      (await call(b + "/sync?since=-1", "GET", owner_token)).status,
      400,
    );
    assert.equal((await call(b + "/ai", "GET", owner_token)).status, 405);
    assert.equal(
      (await call(b + "/sync", "POST", owner_token, null)).status,
      400,
    );
    const bad = Array.from({ length: 50 }, (_, i) => ({
      id: String(i),
      patch: { x: i, y: i },
    }));
    bad.push(null);
    assert.equal(
      (await call(b + "/sync", "POST", owner_token, { edits: bad })).status,
      400,
    );
    assert.deepEqual(
      (await call(b + "/objects", "GET", owner_token)).data.objects,
      [],
    );
    const t = account.data.token;
    const workspace = (
      await call("workspaces", "POST", t, { name: "Planning" })
    ).data.id;
    assert.equal(
      (await call("workspaces", "GET", t)).data.workspaces[0].id,
      workspace,
    );
    assert.equal(
      (await call("boards", "POST", viewer_token, { workspace })).status,
      403,
    );
    for (const [template, count] of [
      ["retro", 3],
      ["journey", 5],
      ["demo", null],
    ]) {
      const createdBoard = await call("boards", "POST", t, {
        workspace,
        template,
      });
      assert.equal(createdBoard.status, 201);
      const path = "boards/" + createdBoard.data.id;
      const state = (await call(path + "?initial=1", "GET", t)).data;
      assert.equal(state.role, "owner");
      if (count) assert.equal(state.initial.objects.length, count);
      else assert.ok(state.initial.objects.length);
      assert.equal(
        (await call(path, "PATCH", t, { name: "Review" })).data.name,
        "Review",
      );
      assert.equal(
        (await call(path + "/members", "GET", t)).data.members.length,
        1,
      );
      const link = await call(path + "/share", "POST", t, { role: "viewer" });
      assert.equal(
        (await call("invite/" + link.data.code, "POST", t)).data.role,
        "owner",
      );
    }
    assert.equal((await call("boards", "GET", t)).data.boards.length, 3);
    assert.deepEqual(
      (await call("notifications", "POST", t)).data.notifications,
      [],
    );
    const presence = await call(b + "/presence", "POST", owner_token, {
      client: "desktop",
      x: 23,
      y: 44,
    });
    assert.equal(presence.data.users[0].x, 23);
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
    const loadStart = performance.now(),
      loaded = await call(b + "/objects", "GET", viewer_token),
      ms = performance.now() - loadStart;
    assert.equal(loaded.data.objects.length, 2001);
    assert.ok(ms < 2000);
    console.log(
      "2000-object API load ms:",
      Math.round(ms),
      "seed ms:",
      Date.now() - start,
    );
    // Force compaction, then resume a stale offline reader.
    for (let chunk = 0; chunk < 6; chunk++) {
      const edits = Array.from({ length: 100 }, (_, i) => ({
        id: "bulk-0",
        op: "post-load-" + chunk + "-" + i,
        patch: { text: "revision " + chunk + "." + i },
      }));
      assert.equal(
        (await call(b + "/sync", "POST", editor_token, { edits })).status,
        200,
      );
    }
    const resumed = (await call(b + "/sync?since=1", "GET", viewer_token)).data;
    assert.equal(resumed.reset, true);
    assert.equal(
      resumed.objects.find((o) => o.id === "bulk-0").text,
      "revision 5.99",
    );
    const history = (await call(b + "/versions", "GET", owner_token)).data;
    assert.ok(history.versions.some((v) => v.name === "Automatic checkpoint"));
  } finally {
    globalThis.localServer?.kill();
  }
});
