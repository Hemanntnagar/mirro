import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const base = process.env.BASE_URL || "http://localhost:38761";
async function post(path, token, body = {}) {
  const response = await fetch(base + "/api/" + path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: JSON.stringify(body),
  });
  if (!response.ok)
    throw Error(
      path +
        " " +
        response.status +
        " " +
        (await response.text()).slice(0, 130),
    );
  return response.json();
}
const { board_id, owner_token } = await post("eval/session");
const path = "boards/" + board_id;
const { code } = await post(path + "/share", owner_token, { role: "editor" });
const browser = await chromium.launch({ channel: "chrome" });
try {
  const pages = await Promise.all(
    Array.from({ length: 10 }, async (_, i) => {
      const p = await browser.newPage({
        viewport: { width: 1440, height: 900 },
      });
      p.setDefaultTimeout(12000);
      p.on("pageerror", console.error);
      await p.goto(
        base +
          (i
            ? "/?invite=" + code
            : "/board/" + board_id + "?token=" + owner_token),
      );
      await p.waitForFunction(
        () =>
          document.querySelector("#status").textContent.includes("saved") &&
          location.pathname.startsWith("/board/"),
      );
      return p;
    }),
  );
  async function add(p, i) {
    await p.locator("[data-tool=sticky]").click();
    await p.mouse.click(160 + (i % 5) * 175, 210 + Math.floor(i / 5) * 220);
  }
  async function count(n) {
    await Promise.all(
      pages.map((p) =>
        p.waitForFunction(
          (n) =>
            Number(document.querySelector("#objectCount").textContent) === n,
          n,
        ),
      ),
    );
  }
  await Promise.all(pages.map(add));
  await count(10);
  await pages[0].waitForFunction(
    () => document.querySelectorAll(".remote-cursor").length >= 9,
  );
  await pages[1].context().setOffline(true);
  await add(pages[1], 0);
  await add(pages[2], 1);
  if (process.env.MIRRO_CANVAS) {
    const tab = pages[1];
    await tab.waitForFunction(() =>
      Boolean(document.documentElement.dataset.revision),
    );
    await tab.waitForFunction(
      () => document.documentElement.dataset.live === "connected",
    );
    await tab.waitForFunction(() =>
      document.querySelector("#status").textContent.includes("Offline"),
    );
    await tab.evaluate(async () => {
      const stores = await indexedDB.databases();
      if (!stores.some((db) => db.name.startsWith("mirro-pending-")))
        throw Error("IndexedDB outbox missing");
      for (const key of Object.keys(localStorage))
        if (key.startsWith("mirro-offline-")) localStorage.removeItem(key);
    });
    await tab.route("**/sync", (r) => r.abort());
    await tab.context().setOffline(false);
    await tab.reload();
    await tab.waitForFunction(() =>
      document.querySelector("#status").textContent.includes("Offline"),
    );
    await tab.unroute("**/sync");
  } else await pages[1].context().setOffline(false);
  await count(12);
  await pages[0].locator("[data-ai=summary]").click();
  await count(13);
  await pages[0].locator("#undo").click();
  await count(12);
  assert.equal(await pages[0].locator(".object.text").count(), 0);
  await pages[0].locator("#redo").click();
  await count(13);
  await pages[0].locator(".object.text").first().waitFor();
  console.log(
    "Ten collaborators converged after offline edits, AI summary, undo and redo",
  );
  const owner = pages[0];
  await owner.locator("#help").click();
  await owner.getByText("Draw a system", { exact: true }).click();
  await owner.getByText(/Name two shapes/).waitFor();
  await owner.locator("#modalClose").click();
  await owner.locator("#prompt").fill("Client → API → Database");
  await owner.locator("#generate").click();
  await owner.locator(".object.rect").first().waitFor();
  await owner.locator("[data-ai=critique]").click();
  await owner.locator("#reviewLinks button").first().click();
  await owner.locator(".comment-text").first().waitFor();
  const batch = await post("eval/session");
  for (let i = 0; i < 2000; i += 100)
    await post("boards/" + batch.board_id + "/sync", batch.owner_token, {
      edits: Array.from({ length: 100 }, (_, j) => ({
        id: String(i + j),
        patch: {
          type: "sticky",
          text: "Idea " + (i + j),
          x: ((i + j) % 50) * 200,
          y: Math.floor((i + j) / 50) * 160,
          w: 180,
          h: 140,
          deleted: false,
        },
      })),
    });
  const p = pages[0],
    start = performance.now();
  await p.goto(
    base + "/board/" + batch.board_id + "?token=" + batch.owner_token,
  );
  await p.waitForFunction(
    () =>
      document.querySelector("#objectCount").textContent === "2000" &&
      document.querySelector(".sticky"),
  );
  await p.evaluate(
    () =>
      new Promise((done) =>
        requestAnimationFrame(() => requestAnimationFrame(() => done(true))),
      ),
  );
  const ms = performance.now() - start;
  console.log("2000 object browser load", Math.round(ms), "ms");
  assert.ok(ms < 2000);
  await p.setViewportSize({ width: 390, height: 844 });
  await p.locator("[data-tool=sticky]").waitFor();
  assert.equal(await p.locator("#status").getAttribute("role"), "status");
  assert.equal(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    true,
  );
} finally {
  await browser.close();
}
