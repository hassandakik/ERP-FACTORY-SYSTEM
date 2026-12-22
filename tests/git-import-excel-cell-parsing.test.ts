/**
 * Cell parsing for the GIT tracking Excel import
 * (server/routes/git/gitImportExcelParsing.ts): Excel dates arrive as Date
 * objects, serial numbers or regional strings; blank cells arrive as 0.
 */
import { describe, expect, it } from "vitest";
import {
  STATUS_CANONICAL,
  norm,
  parseImportAmount,
  toDateStr,
  toOptStr,
  toStr,
} from "../server/routes/git/gitImportExcelParsing";

describe("text cells", () => {
  it("formats dates in UTC and trims other values", () => {
    expect(toStr(new Date("2026-03-04T23:30:00Z"))).toBe("2026-03-04");
    expect(toStr("  MSCU123  ")).toBe("MSCU123");
    expect(toStr(null)).toBe("");
    expect(toStr(undefined)).toBe("");
  });

  it("treats Excel blank zeros as empty optional text", () => {
    expect(toOptStr(0)).toBe("");
    expect(toOptStr(" 0 ")).toBe("");
    expect(toOptStr("")).toBe("");
    expect(toOptStr(null)).toBe("");
    expect(toOptStr(" Shop A ")).toBe("Shop A");
  });
});

describe("toDateStr", () => {
  it("reads Date objects and ISO, slash, dash and dotted day-first dates", () => {
    expect(toDateStr(new Date("2026-02-07T00:00:00Z"))).toBe("2026-02-07");
    expect(toDateStr("2026-02-07")).toBe("2026-02-07");
    expect(toDateStr("7/2/2026")).toBe("2026-02-07");
    expect(toDateStr("07-02-2026")).toBe("2026-02-07");
    expect(toDateStr("7.2.2026")).toBe("2026-02-07");
  });

  it("converts Excel serial numbers within the supported years", () => {
    expect(toDateStr(46060)).toBe("2026-02-07");
    expect(toDateStr("46060")).toBe("2026-02-07");
  });

  it("keeps text it cannot read as a date and blanks empty cells", () => {
    expect(toDateStr(0)).toBe("");
    expect(toDateStr("0")).toBe("");
    expect(toDateStr(" ")).toBe("");
    expect(toDateStr(null)).toBe("");
    expect(toDateStr("31/02/2026x")).toBe("31/02/2026x");
    expect(toDateStr("99/99/2026")).toBe("99/99/2026");
    expect(toDateStr("99-99-2026")).toBe("99-99-2026");
    expect(toDateStr("99.99.2026")).toBe("99.99.2026");
    expect(toDateStr("500")).toBe("500");
    expect(toDateStr(1000.5)).toBe("1000.5");
    expect(toDateStr("TBA")).toBe("TBA");
  });
});

describe("amounts, headers and statuses", () => {
  it("accepts plain or thousands-grouped non-negative amounts within the limit", () => {
    expect(parseImportAmount(1250.5)).toBe("1250.5");
    expect(parseImportAmount("1,250.50")).toBe("1250.5");
    expect(parseImportAmount(-1)).toBeNull();
    expect(parseImportAmount(Number.NaN)).toBeNull();
    expect(parseImportAmount(2_000_000_000)).toBeNull();
    expect(parseImportAmount("1,25")).toBeNull();
    expect(parseImportAmount("2,000,000,000")).toBeNull();
  });

  it("normalises headers and maps statuses case-insensitively", () => {
    expect(norm("New ETA (YYYY-MM-DD)")).toBe("newetayyyymmdd");
    expect(STATUS_CANONICAL["at port"]).toBe("At Port");
    expect(STATUS_CANONICAL.otw).toBe("OTW");
  });
});
