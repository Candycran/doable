// Test compilation only; FastAPI serves this isolated browser harness.
import { build } from "esbuild";
import { profile } from "./profile.mjs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const frontend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
await import("../../scripts/build-vault.mjs");
await build({ absWorkingDir: frontend, entryPoints: ["tests/vault/entry.ts"], outfile: path.resolve(frontend, "../tmp/phase03b3/client.js"), bundle: true, platform: "browser", format: "iife", target: "es2022",
  plugins: process.env.DOABLE_PROFILE ? [profile] : [] });
