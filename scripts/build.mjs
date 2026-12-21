import fs from "node:fs";
import path from "node:path";
const assets = Object.fromEntries(
  ["index.html", "styles.css", "app.js"].map((f) => [
    f,
    fs.readFileSync("public/" + f, "utf8"),
  ]),
);
const ai = fs
  .readFileSync("src/ai.js", "utf8")
  .replace(/export (async )?function/g, "$1function");
const core = fs
  .readFileSync("src/core.js", "utf8")
  .replace(/^import .*\n/, "")
  .replace(/export async function handle/, "async function handle");
const worker =
  ai +
  "\n" +
  core +
  "\nconst ASSETS=" +
  JSON.stringify(assets) +
  ';\nexport default {fetch(req,env,ctx){const p=new URL(req.url).pathname;if(p.startsWith("/api/"))return handle(req,env,ctx);const file=p==="/styles.css"?"styles.css":p==="/app.js"?"app.js":"index.html";return new Response(ASSETS[file],{headers:{"Content-Type":file.endsWith(".js")?"text/javascript;charset=utf-8":file.endsWith(".css")?"text/css;charset=utf-8":"text/html;charset=utf-8","Cache-Control":"no-cache","X-Content-Type-Options":"nosniff"}})}};';
fs.mkdirSync("dist/server", { recursive: true });
fs.mkdirSync("dist/.openai", { recursive: true });
fs.writeFileSync("dist/server/index.js", worker);
fs.copyFileSync(".openai/hosting.json", "dist/.openai/hosting.json");
