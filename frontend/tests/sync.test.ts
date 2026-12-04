import { afterEach, describe, expect, it, vi } from "vitest";
import { Intent, orderPending, Pending, validateReceipt } from "../src/domain/contracts";
import { validateEvent } from "../src/domain/server-state";
import { SyncTransport } from "../src/sync/transport";

afterEach(() => vi.unstubAllGlobals());

describe("sync contracts (pure logic, not browser persistence evidence)", () => {
  it("orders 1000 queued operations and isolates a rejected parent from unrelated work", () => {
    const ids = Array.from({ length: 1000 }, () => crypto.randomUUID());
    const pending = ids.map((id, index) => ({ intent: { operation_id: id, depends_on: index && index % 100 !== 0 ? [ids[index - 1]!] : [] } as Intent, digest: "0".repeat(64), state: index === 100 ? "rejected" : "queued", receipt: null, blocked_by: [] }) as Pending);
    const original = JSON.stringify(pending);
    const ordered = orderPending([...pending].reverse());
    expect(ordered).toHaveLength(1000);
    expect(ordered.find(p => p.intent.operation_id === ids[199])?.state).toBe("blocked_dependency");
    expect(ordered.find(p => p.intent.operation_id === ids[200])?.state).toBe("queued");
    expect(JSON.stringify(pending)).toBe(original);
    const positions = new Map(ordered.map((p, i) => [p.intent.operation_id, i]));
    for (const p of ordered) for (const dependency of p.intent.depends_on) expect(positions.get(dependency)).toBeLessThan(positions.get(p.intent.operation_id)!);
  });
  it("rejects incompatible events and terminal receipts without actual server receipt time", () => {
    expect(() => validateEvent({ schema_version: 2 } as never)).toThrow("INVALID_SERVER_EVENT");
    expect(() => validateReceipt({ operation_id: crypto.randomUUID(), digest: "0".repeat(64), status: "accepted", result: {} })).toThrow("MISSING_SERVER_RECEIPT_TIME");
  });
  it("bounds Retry-After and does not surface private server error details", async () => {
    vi.stubGlobal("location", { protocol: "https:", hostname: "synthetic.invalid" });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ detail: "Synthetic private submitted value" }), { status: 429, headers: { "Retry-After": "999999" } })));
    await expect(new SyncTransport(async () => "synthetic").request("/api/v1/sync/status", null, undefined, new AbortController().signal)).rejects.toMatchObject({ status: 429, retryAfter: 86400, code: "SYNC_REQUEST_FAILED" });
  });
  it("refuses response streams beyond the protocol bound", async () => {
    vi.stubGlobal("location", { protocol: "https:", hostname: "synthetic.invalid" });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("x".repeat(256 * 1024 + 1))));
    await expect(new SyncTransport(async () => "synthetic").request("/api/v1/sync/status", null, undefined, new AbortController().signal)).rejects.toThrow("RESPONSE_TOO_LARGE");
  });
});
