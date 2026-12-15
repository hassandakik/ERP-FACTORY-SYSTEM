import { describe, expect, it } from "vitest";
import { defined } from "@shared/defined";

describe("defined", () => {
  it("returns a present value, including falsy ones", () => {
    expect(defined(0, "count")).toBe(0);
    expect(defined("", "label")).toBe("");
    expect(defined(false, "flag")).toBe(false);
  });

  it("throws, naming the value, when it is null or undefined", () => {
    expect(() => defined(null, "the ENTRY worksheet")).toThrow("Expected the ENTRY worksheet to be defined");
    expect(() => defined(undefined, "row")).toThrow("Expected row to be defined");
  });
});
