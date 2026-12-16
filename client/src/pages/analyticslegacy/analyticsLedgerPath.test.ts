import { describe, expect, it } from "vitest";
import { analyticsLedgerPath } from "./analyticsLedgerPath";

describe("Analytics monthly ledger links", () => {
  it("keeps Properties accounts inside the Properties workspace", () => {
    expect(analyticsLedgerPath("properties", 42)).toBe("/properties/ledger-monthly/42");
  });

  it("preserves existing ERP and Factory report links", () => {
    expect(analyticsLedgerPath("erp", 42)).toBe("/ledger-monthly/42");
    expect(analyticsLedgerPath("factory", 42)).toBe("/ledger-monthly/42");
  });
});
