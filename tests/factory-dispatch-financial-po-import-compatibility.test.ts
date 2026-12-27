/**
 * Phase 6 staged guard and importer regression tests.
 * Authored per request; DO NOT RUN tests/CI until the owner approves later.
 */
import { describe, expect, it, vi, beforeEach } from "vitest";
import type { StockItem, Supplier } from "@shared/schema";
import type { PoImportPreviewContainer } from "../server/services/import/po-import-preview";

const { getStockItemByCodeOrAlias } = vi.hoisted(() => ({
  getStockItemByCodeOrAlias: vi.fn(),
}));
vi.mock("../server/storage", () => ({
  storage: { getStockItemByCodeOrAlias },
}));
import {
  parseFactoryTripPoIdentity,
  validateFactoryDispatchPoImport,
} from "../server/services/import/factoryDispatchPoImportGuard";

// The guard reads only these columns; the remaining row fields are irrelevant here.
function stockItem(fields: Partial<StockItem>): StockItem {
  return fields as StockItem;
}
function supplier(fields: Partial<Supplier>): Supplier {
  return fields as Supplier;
}
function stockItems(rows: Partial<StockItem>[]): StockItem[] {
  return rows.map(stockItem);
}

const fakeStock = { id: 33, code: "A100", name: "T-Shirts", deletedAt: null };
const fakeSupplier = { id: 7, code: "SUP-01", active: true, deletedAt: null };
function preview(): PoImportPreviewContainer {
  return {
    containerNumber: "FD-4-123-5",
    supplierCode: "SUP-01",
    itemsCount: 2,
    itemsTotal: 14.5,
    chargesTotal: 10.5,
    grandTotal: 25,
    items: [
      {
        poNumber: "FDPO-4-123-5",
        supplierCode: "SUP-01",
        barcode: "A100",
        itemName: "T-Shirts",
        quantity: 2,
        rate: 6,
        lineTotal: 12,
        currency: "USD",
        stockItemId: null,
      },
      {
        poNumber: "FDPO-4-123-5",
        supplierCode: "SUP-01",
        barcode: "B200",
        itemName: "Jeans",
        quantity: 1,
        rate: 2.5,
        lineTotal: 2.5,
        currency: "USD",
        stockItemId: null,
      },
    ],
    charges: { freight: 10, surcharge: 1, fumigation: 0, documentCharges: 0, discount: 0.5 },
  };
}
beforeEach(() => getStockItemByCodeOrAlias.mockReset());
describe("Factory dispatch → Normal ERP PO import compatibility", () => {
  it("recognizes canonical Factory trip identity and rejects an altered PO or missing origin", () => {
    const correct = parseFactoryTripPoIdentity("FD-4-123-5", ["FDPO-4-123-5", "FDPO-4-123-5"]);
    expect(correct.errors).toEqual([]);
    expect(correct.identity).toMatchObject({ factoryCompanyId: 4, factoryOrderId: 123, factoryDispatchId: 5 });
    expect(parseFactoryTripPoIdentity("FD-4-123-5", ["FDPO-4-123-6"]).errors).toHaveLength(1);
    expect(parseFactoryTripPoIdentity("FD-4-0123-5", ["FDPO-4-0123-5"]).errors).toHaveLength(1);
    expect(parseFactoryTripPoIdentity("OTW-123", ["FDPO-4-123-5"]).errors).toHaveLength(1);
    expect(parseFactoryTripPoIdentity("OTW-123", ["MY-PO"]).identity).toBeNull();
  });

  it("allows exact code or alias, but not a product-name fallback", async () => {
    getStockItemByCodeOrAlias.mockImplementation(async (code: string) =>
      code === "A100"
        ? fakeStock
        : code === "B200"
          ? { id: 34, code: "B200", name: "Jeans", deletedAt: null }
          : undefined
    );
    const items = [fakeStock, { id: 34, code: "B200", name: "Jeans", deletedAt: null }];
    const ok = await validateFactoryDispatchPoImport(71, preview(), supplier(fakeSupplier), stockItems(items));
    expect(ok.errors).toEqual([]);
    expect(ok.supplierTotal).toBe("25.00");
    expect(ok.resolvedItems).toEqual([
      { index: 0, stockItemId: 33, itemName: "T-Shirts" },
      { index: 1, stockItemId: 34, itemName: "Jeans" },
    ]);
    getStockItemByCodeOrAlias.mockImplementation(async (code: string) => (code === "A100" ? fakeStock : undefined));
    const missing = await validateFactoryDispatchPoImport(71, preview(), supplier(fakeSupplier), stockItems(items));
    expect(missing.errors.some((x) => x.includes("B200") && x.includes("fallback is disabled"))).toBe(true);
  });

  it("rejects wrong supplier, duplicate articles and tampered rate/amount", async () => {
    getStockItemByCodeOrAlias.mockResolvedValue(fakeStock);
    const src = preview();
    const badSupplier = await validateFactoryDispatchPoImport(
      71,
      src,
      supplier({ ...fakeSupplier, code: "OTHER" }),
      stockItems([fakeStock])
    );
    expect(badSupplier.errors.some((x) => x.includes("Supplier_Code"))).toBe(true);
    const mixedSupplier = preview();
    mixedSupplier.items[1].supplierCode = "DIFFERENT";
    expect(
      (
        await validateFactoryDispatchPoImport(71, mixedSupplier, supplier(fakeSupplier), stockItems([fakeStock]))
      ).errors.some((x) => x.includes("Supplier_Code differs"))
    ).toBe(true);
    const dup = preview();
    dup.items[1].barcode = "A100";
    expect(
      (await validateFactoryDispatchPoImport(71, dup, supplier(fakeSupplier), stockItems([fakeStock]))).errors.some(
        (x) => x.includes("repeated article")
      )
    ).toBe(true);
    const prices = preview();
    prices.items[0].rate = 60;
    expect(
      (await validateFactoryDispatchPoImport(71, prices, supplier(fakeSupplier), stockItems([fakeStock]))).errors.some(
        (x) => x.includes("matching line total")
      )
    ).toBe(true);
    const zero = preview();
    zero.items[0].quantity = -2;
    expect(
      (await validateFactoryDispatchPoImport(71, zero, supplier(fakeSupplier), stockItems([fakeStock]))).errors.some(
        (x) => x.includes("positive whole number")
      )
    ).toBe(true);
  });

  it("does not reject valid floating-point rounding dust in importer totals", async () => {
    const src = preview();
    src.items[0].rate = 0.1;
    src.items[0].quantity = 3;
    src.items[0].lineTotal = 0.30000000000000004;
    src.items[1].rate = 0.2;
    src.items[1].quantity = 1;
    src.items[1].lineTotal = 0.2;
    src.itemsTotal = 0.5000000000000001;
    src.charges = { freight: 0.1, surcharge: 0.2, discount: 0, fumigation: 0, documentCharges: 0 };
    src.chargesTotal = 0.30000000000000004;
    src.grandTotal = 0.8000000000000002;
    getStockItemByCodeOrAlias.mockImplementation(async (code: string) =>
      code === "A100" ? fakeStock : { id: 34, code: "B200", name: "Jeans", deletedAt: null }
    );
    const ok = await validateFactoryDispatchPoImport(
      71,
      src,
      supplier(fakeSupplier),
      stockItems([fakeStock, { id: 34, code: "B200", name: "Jeans", deletedAt: null }])
    );
    expect(ok.errors).toEqual([]);
    expect(ok.supplierTotal).toBe("0.80");
  });
});
