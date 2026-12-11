import { describe, expect, it } from "vitest";
import { domainRecords, View } from "../src/domain/server-state";

describe("confirmed plan projection", () => {
  it("uses only selected membership while retaining the source packets", () => {
    const view = [
      { purpose: "records", id: "packet-plan", value: { id: "plan", kind: "week", last_operation: null, data: { original_ids: ["chosen"], addition_ids: [] } } },
      ...["chosen", "rejected"].map(id => ({ purpose: "records", id: `packet-${id}`, value: { id, kind: "occurrence", last_operation: null, data: { week_id: "plan" } } }))
    ] as unknown as View;
    const before = JSON.stringify(view);
    expect(domainRecords(view).filter(r => r.kind === "occurrence").map(r => r.id)).toEqual(["chosen"]);
    expect(JSON.stringify(view)).toBe(before);
  });
  it("keeps superseded drafts encrypted but excludes them from active definitions", () => {
    const view = [
      { purpose: "records", id: "packet", value: { id: "draft", kind: "vision", last_operation: "intent", data: {} } },
      { purpose: "outbox", id: "intent", value: { state: "resolved_superseded", receipt: null } }
    ] as unknown as View;
    expect(domainRecords(view)).toEqual([]);
    expect(view).toHaveLength(2);
  });
});
