import { describe, expect, it } from "vitest";

import {
  limitedTextCheck,
  positiveIdCheck,
  positiveNumberIdCheck,
  requiredTextCheck,
} from "../server/lib/requiredValue";

class SaleError extends Error {}
const build = (message: string) => new SaleError(message);

describe("required value checks", () => {
  it("accepts an id as a number or text, and refuses the rest with the caller's error", () => {
    const positiveId = positiveIdCheck(build);
    expect(positiveId(12, "saleId")).toBe(12);
    expect(positiveId(" 12 ", "saleId")).toBe(12);
    for (const value of [0, -1, 1.5, "", "x", null, undefined, NaN, Infinity]) {
      expect(() => positiveId(value, "saleId")).toThrow(new SaleError("saleId must be a positive integer"));
    }
    expect(() => positiveId(0, "saleId")).toThrow(SaleError);
  });

  it("accepts only a real number when asked to", () => {
    const positiveId = positiveNumberIdCheck(build);
    expect(positiveId(12, "stockId")).toBe(12);
    for (const value of ["12", [12], 0, 1.5, null]) {
      expect(() => positiveId(value, "stockId")).toThrow(new SaleError("stockId must be a positive integer"));
    }
  });

  it("trims required text, turning other values into text", () => {
    const requiredText = requiredTextCheck(build);
    expect(requiredText("  ref ", "reference")).toBe("ref");
    expect(requiredText(0, "reference")).toBe("0");
    for (const value of ["  ", null, undefined]) {
      expect(() => requiredText(value, "reference")).toThrow(new SaleError("reference is required"));
    }
  });

  it("limits text length after trimming and refuses values that are not text", () => {
    const requiredText = limitedTextCheck(build);
    expect(requiredText(" abc ", "note", 3)).toBe("abc");
    expect(() => requiredText(5, "note", 3)).toThrow(new SaleError("note is required"));
    expect(() => requiredText("abcd", "note", 3)).toThrow(new SaleError("note must be at most 3 characters"));
  });
});
