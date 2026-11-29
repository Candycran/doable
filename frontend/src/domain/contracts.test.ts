import { describe, it, expect } from "vitest";
import fixtures from "../../../shared/contracts/validation.json";
import { canonical, digest, uuid5, orderPending, Pending } from "./contracts";
import { validate, SchemaName } from "./validation";
describe("shared offline wire contract", () => {
  it("normalizes partial edits and negative zero", () => {
    expect(validate("VisionPatch", { vision: " Synthetic " })).toEqual({ vision: "Synthetic" });
    const c = fixtures.validation.find(c => c.name === "negative zero normalizes")!;
    expect(validate("ActivityInput", c.input).value).toBe("0.00");
  });
  for (const c of fixtures.validation) it(c.name, () => {
    if (c.valid) expect(() => validate(c.model as SchemaName, c.input)).not.toThrow();
    else expect(() => validate(c.model as SchemaName, c.input)).toThrow(c.error!);
  });
  for (const c of fixtures.identities) it(`identity ${c.name}`, async () => {
    const id = await uuid5(c.name); expect(id).toBe(c.uuid); expect(id.replaceAll("-", "")).toBe(c.bytes);
  });
  for (const [i, c] of fixtures.canonical.entries()) it(`canonical ${i}`, async () => {
    expect(canonical(c.input)).toBe(c.encoded); expect(await digest(c.input)).toBe(c.sha256);
  });
  it("rejects ambiguous encoding and distinguishes absent/null", () => {
    for (const v of [1.1, -0, 2 ** 53, undefined, [undefined], Array(2), "\ud800", { a: undefined }]) expect(() => canonical(v)).toThrow();
    expect(canonical({})).not.toBe(canonical({ a: null }));
  });
  it("propagates missing dependencies and rejects cycles", () => {
    const p = (id: string, deps: string[]) => ({ intent: { operation_id: id, depends_on: deps }, blocked_by: [] }) as unknown as Pending;
    const result = orderPending([p("child", ["parent"]), p("parent", ["missing"])]);
    expect(result.map(r => r.state)).toEqual(["blocked_dependency", "blocked_dependency"]);
    expect(() => orderPending([p("a", ["b"]), p("b", ["a"])])).toThrow("DEPENDENCY_CYCLE");
  });
});
