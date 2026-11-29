import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import path from "node:path";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
await build({ absWorkingDir: root, entryPoints: ["src/vault/worker.ts"],
  outfile: "public/vault-crypto.js", bundle: true, platform: "browser", format: "iife",
  target: ["chrome120", "safari17", "firefox120"], sourcemap: false, legalComments: "eof", minify: true });
