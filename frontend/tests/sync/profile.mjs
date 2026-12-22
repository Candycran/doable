// Probe only the isolated esbuild test bundle. No event contents, keys or IDs.
import { readFile } from "node:fs/promises";

export const profile = {
  name: "timings",
  setup(build) {
    build.onLoad({ filter: /[\\/](vault|server-state)\.ts$/ }, async ({ path }) => {
      let contents = (await readFile(path, "utf8")).replaceAll("\r\n", "\n");
      function span(from, to, name, count = "1") {
        const start = contents.indexOf(from);
        const end = contents.indexOf(to, start + from.length);
        if (start < 0 || end < 0) throw Error("Update timing probe " + name);
        contents = contents.slice(0, start) + "const begin" + name + "=performance.now(); " +
          contents.slice(start, end) + 'globalThis.measurePhase?.("' + name + '",performance.now()-begin' + name + ',' + count + ');\n' + contents.slice(end);
      }
      if (path.endsWith("vault.ts")) {
        span("// Bound preflight reads", "// Permanent reservations", "preflight");
        span("const nonces: string[] = [];", "for (let i = 0; i < writes.length; i++)", "reserve");
        span("for (let i = 0; i < writes.length; i++)", 'await this.db.transaction("rw", this.db.meta, this.db.packets', "seal");
        span("const updates = batch.filter(packet", "// add enforces expected", "revision", "updates.length");
        span("// add enforces expected", "\n          this.check(ticket);", "write", "batch.length");
        span('await this.db.transaction("rw", this.db.meta, this.db.packets, async () => {\n        await this.assertHeader(h, ticket);', "// Callers may announce Saved", "atomic");
        span("const selection = addresses[purpose]", "for (let offset = 0;", "selection", "0");
        span("const group = keys?.slice", "// Queue bounded", "selection", "packets.length");
        span("for (let start = 0; start < packets.length;", "\n          }\n        }\n        const planned", "decrypt", "packets.length");
        span("const planned = await planner(view)", "requireThat(!readOnly", "plan");
        span("if (planned.writes.length) await this.commit", "await this.assertHeader(h, ticket)", "commit", "planned.writes.length");
      } else {
        span("const aliases = new Map<string, string>();", "validateRelationships(result);", "project", "events.length");
        span("validateRelationships(result);", "return result;", "validate", "result.length");
      }
      return { contents, loader: "ts" };
    });
  }
};

export function installMetrics() {
  let times = {};
  let gap = 0, last = performance.now();
  const pulse = () => {
    const now = performance.now();
    gap = Math.max(gap, now - last);
    last = now;
  };
  setInterval(pulse, 50);
  globalThis.measurePhase = (name, duration, count = 1) => {
    const item = times[name] ??= { ms: 0, count: 0 };
    item.ms += duration;
    item.count += count;
  };
  globalThis.readMetrics = () => {
    pulse();
    const result = { times, maxPulseGapMs: Math.round(gap) };
    times = {};
    gap = 0;
    return result;
  };
  document.addEventListener("click", () => measurePhase("foregroundClick", 0));
  const storage = coordinator.storage;
  for (const key of ["stage", "activate", "mark", "acknowledge", "state", "queue"]) {
    const original = storage[key].bind(storage);
    storage[key] = async (...args) => {
      const start = performance.now();
      try { return await original(...args); }
      finally { measurePhase(key, performance.now() - start); }
    };
  }
}
