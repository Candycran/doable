import { describe, expect, it } from "vitest";
import { domainRecords, pageRanges, selectPages, SYNC_STATE, View } from "../src/domain/server-state";

describe("authenticated activation selection", () => {
  it("includes mixed pages, mapped IDs and newer acknowledgements, with legacy fallback", () => {
    const pages = [
      ["old", ["vision", "x"]], ["mixed", ["vision", "c"], ["habit", "a"], ["vision", "a"]],
      ["audit", ["history", "b"]], ["tasks", ["occurrence", "d"]]
    ].map(([id, ...events]) => ({
      id, purpose: "shadow", value: {
        kind: "sync_stage", stage_id: "base", events: events.map(([kind, id]) => ({ kind, id }))
      }
    })) as unknown as View;
    const directory = pageRanges(pages, "base");
    const state = { epoch: "epoch", base_stage: "base", base_seq: 4, applied_seq: 5, base_pages: directory };
    const activation = (seq: number, source = "ack") => ({
      purpose: "control", value: {
        kind: "sync_activation", epoch: state.epoch, source, seq, pages: [{ id: source + seq, first: "b", last: "b" }]
      }
    });
    const view = [{ purpose: "control", id: SYNC_STATE, value: state },
    { purpose: "aliases", value: { local_id: "local", canonical_id: "b" } },
    activation(4), activation(5, "group"), activation(6, "group"), activation(7)] as unknown as View;
    expect(selectPages("local")(view)).toEqual(["mixed", "group5", "ack7"]);
    expect(selectPages()(view)).toEqual(["mixed", "tasks"]);
    expect(selectPages("z")(view)).toEqual([]);
    state.base_pages = null;
    expect(selectPages("local")(view)).toBeUndefined();
  });
});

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
