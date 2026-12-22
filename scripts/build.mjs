import fs from "node:fs";
import { createHash } from "node:crypto";
const assets = Object.fromEntries(
  ["index.html", "styles.css", "app.js"].map((f) => [
    f,
    fs.readFileSync("public/" + f, "utf8"),
  ]),
);
const ai = fs
  .readFileSync("src/ai.js", "utf8")
  .replace(/export (async )?function/g, "$1function");
const statements = fs
  .readFileSync("src/sqlite-statements.js", "utf8")
  .replace("export const", "const");
const core = fs
  .readFileSync("src/core.js", "utf8")
  .replace(/^import .*\n/gm, "")
  .replace(/export async function handle/, "async function handle");
const headers = Object.fromEntries(
  JSON.parse(fs.readFileSync("vercel.json", "utf8")).headers[0].headers.map(
    (h) => [h.key, h.value],
  ),
);
const bootstrap = assets["index.html"]
  .split("<script>")[1]
  .split("</script>")[0];
const hash = createHash("sha256").update(bootstrap).digest("base64");
if (!headers["Content-Security-Policy"].includes("'sha256-" + hash + "'"))
  throw Error("Update vercel.json bootstrap hash to sha256-" + hash);
const worker =
  ai +
  "\n" +
  statements +
  "\n" +
  core +
  "\nconst ASSETS=" +
  JSON.stringify(assets) +
  ";const HEADERS=" +
  JSON.stringify(headers) +
  ';\nexport default {fetch(req,env,ctx){const p=new URL(req.url).pathname;if(p.startsWith("/api/"))return handle(req,{...env,clientIP:req.headers.get("CF-Connecting-IP")},ctx);const file=p==="/styles.css"?"styles.css":p==="/app.js"?"app.js":"index.html";return new Response(ASSETS[file],{headers:{...HEADERS,"Content-Type":file.endsWith(".js")?"text/javascript;charset=utf-8":file.endsWith(".css")?"text/css;charset=utf-8":"text/html;charset=utf-8","Cache-Control":"no-cache","X-Content-Type-Options":"nosniff"}})}};';
fs.mkdirSync("dist/server", { recursive: true });
fs.mkdirSync("dist/.openai", { recursive: true });
fs.writeFileSync("dist/server/index.js", worker);
fs.copyFileSync(".openai/hosting.json", "dist/.openai/hosting.json");
