import { describe, expect, it } from "vitest";
import { parseCorrectionPaste, parseCorrectionRows } from "./bulkStockCorrectionInput";

describe("bulk stock correction import", () => {
  it("parses the exported history and preserves an empty removal field", () => {
    expect(parseCorrectionPaste("7/18/26\tStock In\tHadi 2\tHMD BABY BLANKET 40KG\t1\t"))
      .toEqual([{ date: "2026-07-18", location: "Hadi 2", name: "HMD BABY BLANKET 40KG", produced: 1, remove: "" }]);
  });
  it("supports shifted markdown rows and an Excel date", () => {
    expect(parseCorrectionPaste("| | 9/17/26 | Stock In | Hadi 2 | HMD MEN - JACKET 40 KGS | 2 | |")[0].produced).toBe(2);
    expect(parseCorrectionRows([[new Date("2026-09-17T00:00:00Z"), "Hadi 2", "HMD CWR", 3, 2]])[0].remove).toBe("2");
  });
  it("fails closed for invalid date, excess removal or wrong movement", () => {
    expect(() => parseCorrectionRows([["2/30/26", "Hadi 2", "HMD CWR", 3]])).toThrow();
    expect(() => parseCorrectionRows([["9/17/26", "Hadi 2", "HMD CWR", 3, 4]])).toThrow();
    expect(() => parseCorrectionRows([["9/17/26", "Stock Out", "Hadi 2", "HMD CWR", 3]])).toThrow();
  });
});
