import { chromium } from "playwright-core";
import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const base = "http://127.0.0.1:38761";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const ctx = await browser.newContext();
  await ctx.addInitScript({
    content:
      readFileSync("node_modules/web-vitals/dist/web-vitals.iife.js", "utf8") +
      ';window.metrics={};for(const k of ["CLS","LCP","INP"])webVitals["on"+k](m=>metrics[k]=m.value,{reportAllChanges:true,durationThreshold:16});',
  });
  const p = await ctx.newPage();
  p.setDefaultTimeout(6000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(base);
  await p.waitForURL("**/board/*");
  await p.locator(".object").first().waitFor();
  if (process.env.MIRRO_CANVAS)
    await p.locator("#paint canvas").first().waitFor();
  await p.waitForFunction(() => window.metrics.LCP !== undefined);
  const check = async () => {
    const report = await new AxeBuilder({ page: p })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    console.log(
      "axe",
      report.violations.map((v) => [
        v.id,
        v.nodes.length,
        v.nodes
          .slice(0, 5)
          .map((n) => n.target.join(" "))
          .join(","),
      ]),
    );
    return report.violations.length;
  };

  await p.click("#timer");
  await p.waitForFunction(
    () => document.querySelector("#timer").textContent === "04:59",
  );
  await p.click("#timer");
  await p.click("#timer", { button: "right" });
  assert.equal(await p.textContent("#timer"), "05:00");
  const note = await p
    .getByText("Shipped dark mode ahead of schedule", { exact: true })
    .boundingBox();
  await p.mouse.move(note.x - 4, note.y - 4);
  await p.mouse.down();
  await p.mouse.move(note.x + note.width * 1.5, note.y + note.height * 0.8);
  await p.mouse.up();
  await p.locator(".sticky.selected").nth(1).waitFor();
  assert.equal(await p.locator(".sticky.selected").count(), 2);
  assert.match(
    await p.textContent("[data-ai=cluster] small"),
    /2 selected notes/,
  );
  await p.mouse.click(note.x - 4, note.y - 4);
  await p.keyboard.press("n");
  await p.keyboard.press("Enter");
  const input = p.getByLabel("Object text", { exact: true });
  await input.fill("Research & testing");
  await p.keyboard.press("Control+Enter");
  await p.keyboard.press("Enter");
  await input.fill("Keyboard edit");
  await p.keyboard.press("Control+Enter");
  await p.getByText("Keyboard edit", { exact: true }).waitFor();
  await p.click("#export");
  for (const kind of ["SVG", "PNG"]) {
    const [download] = await Promise.all([
      p.waitForEvent("download"),
      p.click("#export" + kind),
    ]);
    const data = readFileSync(await download.path());
    if (kind === "SVG") assert.match(data.toString(), /Keyboard edit/);
    else assert.equal(data.toString("hex", 0, 8), "89504e470d0a1a0a");
  }
  await p.keyboard.press("Escape");
  await p.click("#profile");

  await p.keyboard.press("Escape");
  await p.waitForFunction(() => document.activeElement.id === "profile");
  await p.evaluate(
    () =>
      new Promise((done) =>
        requestAnimationFrame(() => requestAnimationFrame(() => done())),
      ),
  );
  console.log("Lab vitals", await p.evaluate(() => window.metrics));
  await p.click("#export");
  const [printView] = await Promise.all([
    p.waitForEvent("popup"),
    p.click("#exportPDF"),
  ]);
  await printView.locator("svg").waitFor();
  assert.match(await printView.locator("svg").textContent(), /Keyboard edit/);
  // The popup already calls window.print(). Render the identical markup in a separate print target.
  const target = await ctx.newPage();
  await target.setContent(await printView.content());
  const pdf = await target.pdf();
  await target.close();
  assert.equal(pdf.toString("ascii", 0, 5), "%PDF-");
  await printView.close();
  await p.keyboard.press("Escape");
  console.log("Print view and Chrome PDF passed");
  const issues = await check();
  await p.click("#profile");
  const accountIssues = await check();
  assert.match(
    await p.evaluate(() => localStorage.getItem("mirro-token")),
    /^browser\./,
  );
  const cookie = (await ctx.cookies()).find((c) => c.name === "mirro_session");
  assert.ok(cookie.httpOnly && cookie.sameSite === "Strict");
  const boardUrl = p.url();
  const email = crypto.randomUUID() + "@example.org",
    password = crypto.randomUUID();
  await p.fill("#email", email);
  await p.fill("#password", password);
  await Promise.all([p.waitForEvent("load"), p.click("#register")]);
  await p.waitForURL(boardUrl);
  await p.getByText("Keyboard edit", { exact: true }).waitFor();
  await p.click("#profile");
  await p.getByText("Create recovery code").click();
  await p.fill("#recoveryPassword", password);
  await p.click("#submitRecovery");
  const recovery = await p
    .getByLabel("Recovery code", { exact: true })
    .inputValue();
  assert.equal(recovery.length, 64);
  await p.keyboard.press("Escape");
  await p.click("#profile");
  await Promise.all([p.waitForEvent("load"), p.click("#signout")]);
  await p.waitForURL("**/board/*");
  assert.notEqual(p.url(), boardUrl);
  await p.click("#profile");
  await p.getByText("Reset password with code").click();
  await p.fill("#recoveryCode", recovery);
  const next = crypto.randomUUID();
  await p.fill("#recoveryPassword", next);
  await p.click("#submitRecovery");
  await p.locator("#modal").waitFor({ state: "hidden" });
  await p.click("#profile");
  await p.fill("#email", email);
  await p.fill("#password", next);
  await Promise.all([p.waitForEvent("load"), p.click("#login")]);
  await p.waitForURL(boardUrl);
  await p.getByText("Keyboard edit", { exact: true }).waitFor();
  console.log("Guest ownership, logout, recovery and login passed");
  if (process.env.MIRRO_CANVAS) {
    assert.equal(
      await p.locator("#toolbar button:not([data-slot=button])").count(),
      0,
    );
    assert.equal(await p.locator('script[src="/app.js"]').count(), 0);
    await p.click("[data-tool=rect]");
    assert.equal(
      await p.locator("#toolbar .active").getAttribute("data-tool"),
      "rect",
    );
    await p.click("[data-tool=select]");
  }
  await p.click("#boardTitle");
  await p.fill("#rename", "Temporary edit");
  await p.click("#modalClose");
  await p.click("#boardTitle");
  assert.notEqual(await p.inputValue("#rename"), "Temporary edit");
  await p.click("#allBoards");
  await p.locator("[data-board]").first().waitFor();
  await p.click("#modalClose");
  await p.click("#share");
  await p.selectOption("#inviteRole", "viewer");
  await p.click("#createInvite");
  await p.waitForFunction(() =>
    document.querySelector("#inviteLink").value.includes("invite="),
  );
  await p.click("#modalClose");
  await p.click("#history");
  await p.fill("#checkpointName", "Before review");
  await p.click("#saveVersion");
  await p.getByText("Before review", { exact: true }).waitFor();
  await p.click("#sideClose");
  await p.getByText("Keyboard edit", { exact: true }).click();
  await p.click("#color");
  await p.locator("[data-color]").first().click();
  await p.click("#commentSelect");
  await p.fill("#commentText", "Check this");
  await p.click("#sendComment");
  await p.getByText("Check this", { exact: true }).waitFor();
  assert.equal(await p.inputValue("#commentText"), "");
  await p.click("[data-resolve]");
  await p.getByText("Reopen", { exact: true }).waitFor();
  await p.click("#sideClose");
  await p.click("#notify");
  await p.locator("#sideTitle").getByText("Notifications").waitFor();
  await p.click("#sideClose");
  console.log(
    "Editor controls, dialogs, invites, history and comment resolution passed",
  );
  const mobile = await browser.newPage({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 844 },
  });
  mobile.setDefaultTimeout(6000);
  await mobile.goto(base);
  await mobile.waitForURL("**/board/*");
  await mobile.locator(".object").first().waitFor();
  const count = await mobile.locator("#objectCount").textContent();
  await mobile.tap("[data-tool=sticky]");
  await mobile.touchscreen.tap(195, 350);
  await mobile.waitForFunction(
    (n) =>
      Number(document.querySelector("#objectCount").textContent) ===
      Number(n) + 1,
    count,
  );
  console.log("Touch, keyboard, SVG, PNG and focus checks passed");
  assert.deepEqual(errors, []);
  assert.equal(issues + accountIssues, 0);
} finally {
  await browser.close();
}
