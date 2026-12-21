import { Miniflare } from "miniflare";
import { readFileSync } from "node:fs";
import { spawn } from "node:child_process";
const mf = new Miniflare({
  workers: [
    {
      name: "mirro",
      modules: true,
      scriptPath: "dist/server/index.js",
      d1Databases: ["DB"],
      bindings: { EVAL_ENABLED: "true" },
      compatibilityDate: "2026-08-01",
    },
  ],
  host: "127.0.0.1",
});
try {
  const db = await mf.getD1Database("DB");
  for (const file of ["0000_initial", "0001_indexes", "0002_limits"])
    await db.exec(
      readFileSync("drizzle/" + file + ".sql", "utf8")
        .replaceAll("--> statement-breakpoint", "")
        .trim(),
    );
  const base = (await mf.ready).origin;
  const child = spawn(process.execPath, ["--test", "tests/api.test.mjs"], {
    stdio: "inherit",
    env: { ...process.env, BASE_URL: base },
  });
  process.exitCode = await new Promise((resolve) =>
    child.once("exit", (code) => resolve(code ?? 1)),
  );
} finally {
  await mf.dispose();
}
