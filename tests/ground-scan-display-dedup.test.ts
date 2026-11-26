import { describe, expect, it } from "vitest";
import { groundScanItemsForLocation, rowToScannedBale, uniqueGroundScanItems } from "../client/src/pages/factory/groundscan/utils";
import { normalizeGroundScanReference } from "../shared/groundScanReference";
import { reconcileGroundScan } from "../client/src/pages/factory/groundscan/reconciliation";
import type { GroundScanItem } from "../client/src/pages/factory/groundscan/types";

const row = (id: number, reference_number: string, location_id: number | null): GroundScanItem => ({
  id,
  reference_number,
  location_id,
  article_code: "HMD12698",
  product_name: "CWR - 40KG",
  weight_kg: "40",
  status: "IN_STOCK",
  is_in_loading_order: false,
  scanned_at: "2026-11-26T06:00:00Z",
  date_bale_produced: null,
  worker_name: null,
});

describe("ground scan display", () => {
  it("never mixes All locations and Beirut scans, even with a mixed API response", () => {
    const all = row(1, "REF230811", null);
    const beirut = row(2, "REF230811", 142);
    const dirty = row(3, "\u200FREF230811", 142);
    const other = row(4, "REF230998", 143);
    const rows = [all, beirut, dirty, other];
    expect(groundScanItemsForLocation(rows, "all")).toEqual([all]);
    expect(groundScanItemsForLocation(rows, "142")).toEqual([beirut]);
    expect(groundScanItemsForLocation(rows, "143")).toEqual([other]);
  });

  it("counts case and whitespace variants once and keeps the located observation", () => {
    const located = row(2, "REF230811", 142);
    const other = row(3, "REF230998", 142);
    const items = uniqueGroundScanItems([row(1, " ref230811 ", null), located, other, row(4, "REF230998", 142)]);
    expect(items).toEqual([located, other]);
    expect(items.reduce((sum, item) => sum + Number(item.weight_kg), 0)).toBe(80);
  });

  it("collapses the Beirut RTL mark duplicate and keeps the canonical row and weight", () => {
    const dirty = row(4637, "\u200FREF230811", 142);
    const canonical = { ...row(4645, "REF230811", 142), date_bale_produced: "2026-10-09", worker_name: "Worker" };
    expect(uniqueGroundScanItems([dirty, canonical])).toEqual([canonical]);
    expect(uniqueGroundScanItems([canonical, dirty])).toEqual([canonical]);
    expect(uniqueGroundScanItems([dirty])[0]).toMatchObject({ id: 4637, reference_number: "REF230811" });
    expect(normalizeGroundScanReference("\u200E\u2067 ref230811\u200B\u2069\uFEFF ")).toBe("REF230811");
    const report = reconcileGroundScan(
      [{ referenceNumber: "REF230811", articleCode: "HMD12698", weightKg: "40" }],
      [rowToScannedBale(dirty), rowToScannedBale(canonical)]
    );
    expect(report.scannedBales).toHaveLength(1);
    expect(report.totalScannedWt).toBe(40);
    expect(report.missingBales).toHaveLength(0);
    expect(report.extraBales).toHaveLength(0);
  });
});
