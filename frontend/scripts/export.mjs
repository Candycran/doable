import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
const args = process.argv.slice(2);
const require = createRequire(import.meta.url);
const expo = path.resolve(path.dirname(require.resolve("expo/package.json")), "bin/cli");
const run = spawnSync(process.execPath, [expo, "export", "--platform", "web", ...args], { stdio: "inherit" });
if (run.status !== 0) process.exit(run.status ?? 1);
const dir = args.includes("--output-dir") ? args[args.indexOf("--output-dir") + 1] : "dist";
const index = path.join(dir, "index.html");
const html = (await readFile(index, "utf8")).replace("</head>", `
    <link rel="manifest" href="/app.webmanifest">
    <link rel="apple-touch-icon" href="/doable-180.png">
    <meta name="theme-color" content="#F7F7F2">
  </head>`);
await writeFile(index, html);
const hash = b => createHash("sha256").update(b).digest("hex");
const files = {};
for (const item of (await readdir(dir, { recursive: true })).sort()) {
  const file = item.split(path.sep).join("/");
  if (!/^(index\.html|app\.webmanifest|vault-crypto\.js|doable-(180|192|512)\.png|_expo\/static\/js\/web\/[^/]+\.js|assets\/.+\.(png|webp|gif|ttf))$/.test(file)) continue;
  files["/" + file] = hash(await readFile(path.join(dir, item)));
}
for (const required of ["/vault-crypto.js", "/app.webmanifest", "/doable-180.png", "/doable-192.png", "/doable-512.png"])
  if (!files[required]) throw Error("Incomplete public assets");
const worker = await readFile("packaging/worker.js", "utf8");
const version = hash(JSON.stringify(files) + worker);
await writeFile(path.join(dir, "sw.js"), "const VERSION=" + JSON.stringify(version) +
  ", FILES=" + JSON.stringify(files) + ";\n" + worker);
console.log("Doable shell", version.slice(0, 12), Object.keys(files).length, "files");
