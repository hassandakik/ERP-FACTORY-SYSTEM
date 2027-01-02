import { describe, expect, it } from "vitest";
import { filterPendingBales, emptyPendingBaleFilters, pendingBaleDate } from "./pendingBaleFilters";
import { setAppTimezone } from "@/lib/queryClient";
import type { PendingBaleFilterRow } from "./pendingBaleFilters";

function bale(productName: string, productionDate?: string): PendingBaleFilterRow {
  return {
    details: {
      productionDate,
      productName,
      productId: 1,
      articleCode: "CCR",
      weightKg: "40",
      finalizedBy: null,
      workerName: null,
      productionPositionId: null,
      logoId: null,
      mixBatchId: null,
    },
    createdAt: new Date("2027-01-01T22:10:00Z"),
  };
}

describe("pending bale filters", () => {
  const rows = [bale("CCR WHITE", "2027-01-01"), bale("CCR WHITE", "2027-01-02"), bale("DRESS", "2027-01-02")];

  it("combines inclusive production dates and case-insensitive item names", () => {
    expect(filterPendingBales(rows, { from: "2027-01-02", to: "2027-01-02", item: " white " })).toEqual([rows[1]]);
    expect(filterPendingBales(rows, { from: "", to: "2027-01-01", item: "" })).toEqual([rows[0]]);
    expect(filterPendingBales(rows, emptyPendingBaleFilters)).toEqual(rows);
  });

  it("uses the original selected production date and company-local day for legacy FIN rows", () => {
    setAppTimezone("Asia/Beirut");
    expect(pendingBaleDate(rows[0])).toBe("2027-01-01");
    expect(pendingBaleDate(bale("CCR WHITE"))).toBe("2027-01-02");
  });

  it("does not match an inverted date range or unmatched product", () => {
    expect(filterPendingBales(rows, { from: "2027-01-03", to: "2027-01-01", item: "" })).toEqual([]);
    expect(filterPendingBales(rows, { ...emptyPendingBaleFilters, item: "JACKET" })).toEqual([]);
  });
});
