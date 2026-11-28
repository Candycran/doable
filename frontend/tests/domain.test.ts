import { describe, expect, it } from "vitest";
import fixtures from "../../shared/fixtures/execution.json";
import { boundaries, evaluate, type GoldenCase } from "../src/domain/calculations";

describe("shared execution golden fixtures", () => {
  for (const fixture of fixtures as GoldenCase[]) {
    it(fixture.name, () => expect(evaluate(fixture)).toEqual(fixture.expected));
  }
  it("rejects a reset week as an execution week", () => {
    expect(() => boundaries("2028-01-01", 13)).toThrow();
  });
});
