import { describe, expect, it } from "vitest";
import { pendingBaleReference, pendingBaleId } from "../shared/pendingBaleReferences";
import { stockEntryInput, pendingStockEntryInput } from "../server/routes/factory/stock/stockEntryRoutesSchemas";
import { hasTable, columnDefinition } from "./helpers/schemaManifest";

describe("pending bale identifiers and request boundary", () => {
  it("generates an exact FIN code, distinct from stock REF codes", () => {
    expect(pendingBaleReference(1)).toBe("FIN000001");
    expect(pendingBaleId(" fin000001 ")).toBe(1);
    expect(pendingBaleId("REF000001")).toBeNull();
    expect(pendingBaleId("FIN000000")).toBeNull();
    expect(pendingBaleId("FIN0000001")).toBeNull();
    expect(pendingBaleId(pendingBaleReference(1000000))).toBe(1000000);
  });
  it("preserves the normal request and validates pending IDs", () => {
    expect(stockEntryInput.body.safeParse({ items: [{ productId: 1, qty: 2 }], erpLocationId: 1 }).success).toBe(true);
    expect(pendingStockEntryInput.body.safeParse({ pendingIds: [1, 2] }).success).toBe(true);
    expect(pendingStockEntryInput.body.safeParse({ pendingIds: [0] }).success).toBe(false);
    expect(pendingStockEntryInput.body.safeParse({ pendingIds: Array(501).fill(1) }).success).toBe(false);
  });
  it("stores pending separately from physical stock", () => {
    expect(hasTable("factory_pending_bales")).toBe(true);
    expect(columnDefinition("factory_pending_bales", "final_reference")?.notNull).toBe(false);
    expect(columnDefinition("factory_pending_bales", "details")?.type).toBe("jsonb");
  });
});
