/**
 * readErpNetPositionReconciliation reads the posted sales and stock mixing
 * evidence for one company, and only reads the live-only checks (missing
 * purchase documents, inventory cost basis, pending supplier opening) and the
 * periodic-inventory capitalization evidence when they apply. A company with
 * no postings reads as all zeros, with the checks it skipped left null.
 */
import { describe, expect, it } from "vitest";
import { readErpNetPositionReconciliation } from "../server/services/stats/erpNetPositionReconciliation";
import {
  createTenantDatabaseScope,
  runWithDatabaseScopeRuntimeContext,
} from "../server/services/security/databaseScopeRuntimeContext";

const EMPTY_COMPANY = 2_000_000_001;
const read = (periodic: boolean, live: boolean) =>
  runWithDatabaseScopeRuntimeContext(createTenantDatabaseScope(EMPTY_COMPANY), () =>
    readErpNetPositionReconciliation(EMPTY_COMPANY, "2026-12-01", periodic, live, [])
  );
const zeros = {
  salesRevenue: 0,
  salesCost: 0,
  salesInventoryCost: 0,
  containerCostCorrectionEffect: 0,
  advanceDeductionEffect: 0,
  capitalizedReceiptCharges: 0,
  linkedReceiptValuationDifference: 0,
  stockMixingAdjustment: 0,
  postedMixingAdjustment: 0,
  mixingVoucherCount: 0,
  legacyMixingLineCount: 0,
  missingMixingDocumentCount: 0,
};

describe("ERP net position reconciliation read", () => {
  it("skips the live-only and periodic checks a historical perpetual read does not need", async () => {
    expect(await read(false, false)).toEqual({
      ...zeros,
      periodicInventory: false,
      inventoryCostBasisDifference: null,
      inventoryQuantityMismatchCount: null,
      unpostedSupplierOpeningDifference: null,
      offloadedUnpostedPurchaseCount: null,
    });
  });

  it("counts offloads without purchase documents on a live read", async () => {
    expect(await read(false, true)).toMatchObject({ ...zeros, offloadedUnpostedPurchaseCount: 0 });
  });

  it("adds the periodic capitalization and cost basis evidence on a live periodic read", async () => {
    const result = await read(true, true);
    expect(result).toMatchObject({ ...zeros, periodicInventory: true, offloadedUnpostedPurchaseCount: 0 });
    expect(result.unpostedSupplierOpeningDifference).not.toBeUndefined();
  });

  it("reads periodic capitalization evidence for a historical periodic read without the live checks", async () => {
    expect(await read(true, false)).toMatchObject({
      ...zeros,
      periodicInventory: true,
      inventoryCostBasisDifference: null,
      unpostedSupplierOpeningDifference: null,
      offloadedUnpostedPurchaseCount: null,
    });
  });
});
