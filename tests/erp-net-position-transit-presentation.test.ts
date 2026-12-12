import { describe, expect, it } from "vitest";
import { groupErpNetPositionTransit } from "../server/services/accounting/groupErpNetPositionTransit";
import { projectCutoverOtw, type CutoverOtwRow } from "../server/services/accounting/erp-net-position-otw/propertiesCutoverOtwProjection";

const stock = { code: "STOCK_OTW", name: "Stock On The Way", category: "Stock OTW", value: 4_188_483.12 };
const newImport = {
  id: 7,
  code: "PCT-GIT-13",
  name: "Goods in transit — Hassan Trading",
  category: "Asset",
  value: 50_625.25,
};
const cash = { id: 8, code: "CASH", name: "Goods in transit reserve", category: "Asset", value: 45_000 };
const cutoff: CutoverOtwRow = {
  tradeId: 1,
  containerId: 2,
  sourceCompanyId: 13,
  destinationCompanyId: 1,
  state: "active",
  originKind: "excel",
  batchState: "confirmed",
  cutoverDate: "2026-12-08",
  receiptDate: null,
  cancelDate: null,
  originalCompanyId: null,
  originalImportDate: null,
  originalCost: null,
  periodicMode: null,
  capitalizationMode: null,
  revisionDelta: "0",
};

describe("ERP Stock On The Way display", () => {
  it("includes the new import from its journal once, with no balance or unrelated-account change", () => {
    // The existing OTW valuation puts a newly imported linked container in its destination ledger only.
    expect(projectCutoverOtw(1, "2026-12-09", [cutoff]).additionalUsd).toBe("0.00");
    expect(projectCutoverOtw(13, "2026-12-09", [cutoff]).excludedPhysicalIds).toEqual([2]);
    const rows = [stock, cash, newImport];
    const cats = { asset_Asset: 95_625.25, "asset_Stock OTW": stock.value, liability_Suppliers: 23 };
    groupErpNetPositionTransit("erp", rows, cats);
    expect(rows).toHaveLength(2);
    expect(rows).toEqual(expect.arrayContaining([cash, { ...stock, value: 4_239_108.37 }]));
    expect(cats).toEqual({ asset_Asset: 45_000, "asset_Stock OTW": 4_239_108.37, liability_Suppliers: 23 });
  });

  it("shows a single Stock On The Way line when all in-transit stock is ledger-owned", () => {
    const rows = [
      { ...newImport, code: "GOODS_IN_TRANSIT", value: 1.01 },
      { ...newImport, id: 9, code: "IC-GIT-4", value: 2.02 },
    ];
    groupErpNetPositionTransit("erp", rows);
    expect(rows).toEqual([{ ...stock, value: 3.03 }]);
  });

  it("leaves computed-only, unrelated named accounts, and supplier partners unchanged", () => {
    const notLedger = { ...newImport, id: undefined, partyKind: "supplier", value: 12.01 };
    const legacy = [cash, stock, notLedger];
    groupErpNetPositionTransit("erp", legacy);
    expect(legacy).toEqual([cash, stock, notLedger]);
    const partner = [stock, newImport];
    groupErpNetPositionTransit("supplier_partner", partner);
    expect(partner).toEqual([stock, newImport]);
  });
});
