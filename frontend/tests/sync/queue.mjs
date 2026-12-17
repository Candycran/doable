// Isolated diagnostic, independent of the 113-operation recovery acceptance case.
import assert from "node:assert/strict";
import { devices, results, record, pass, device, command, sync, edit } from "./acceptance.mjs";
import { installMetrics } from "./profile.mjs";

try {
  const a = await device(), vision = crypto.randomUUID();
  await command(a, { type: "vision.create", entity_id: vision, payload: { vision: "Synthetic diagnostic" } });
  await sync(a);
  await a.context.setOffline(true);
  await a.page.evaluate(installMetrics);
  for (let i = 0; i < 8; i++) await edit(a, "vision", vision, { vision: `Synthetic edit ${i}` });
  results.measurements.push({ task: "offline", ...await a.page.evaluate(() => readMetrics()) });
  await a.context.setOffline(false);
  await sync(a);
  results.measurements.push({ task: "drain", ...await a.page.evaluate(() => readMetrics()) });
  assert.ok(await a.page.evaluate(async () => {
    const q = await coordinator.storage.queue();
    return q.length === 9 && q.every(p => p.state === "acknowledged" &&
      p.receipt.operation_id === p.intent.operation_id && p.receipt.digest === p.digest);
  }));
  await pass("Eight dependent edits reconciled with matching receipts");
  results.complete = true;
} finally {
  for (const d of devices) await d.context?.close();
  await record(results.current);
}
