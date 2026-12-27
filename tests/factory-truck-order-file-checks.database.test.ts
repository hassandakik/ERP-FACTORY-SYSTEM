/**
 * The checks on a factory truck's purchase order file before it is imported
 * into the ERP: identity, supplier, article codes, amounts and totals.
 */
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { defined } from "@shared/defined";
import { suppliers } from "@shared/schema";
import type { PoImportPreviewContainer, PoImportPreviewItem } from "../server/services/import/po-import-preview";
import {
  parseFactoryTripPoIdentity,
  validateFactoryDispatchPoImport,
} from "../server/services/import/factoryDispatchPoImportGuard";
import { db } from "../server/db";
import { storage } from "../server/storage";
import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

async function setup(w: FactoryWorld) {
  const insert = rowInserter(w.one);
  const supplierId = await insert("suppliers", {
    company_id: w.companyId,
    code: "FACT",
    legal_name: "Factory",
    email: "f@test.invalid",
  });
  await insert("stock_items", { company_id: w.companyId, code: "ART-1", name: "Article 1", uom: "BALE" });
  await insert("stock_items", { company_id: w.companyId, code: "ART-2", name: "Article 2", uom: "BALE" });
  const [supplier] = await db.select().from(suppliers).where(eq(suppliers.id, supplierId));
  const items = await storage.getAllStockItems(w.companyId);
  const check = (container: PoImportPreviewContainer) =>
    validateFactoryDispatchPoImport(w.companyId, container, supplier, items);
  return { check, supplier, items };
}

const line = (over: Partial<PoImportPreviewItem> = {}): PoImportPreviewItem => ({
  poNumber: "FDPO-3-4-5",
  supplierCode: "FACT",
  barcode: "ART-1",
  itemName: "Article 1",
  quantity: 2,
  rate: 50,
  lineTotal: 100,
  currency: "USD",
  ...over,
});

const file = (over: Partial<PoImportPreviewContainer> = {}): PoImportPreviewContainer => {
  const items = over.items ?? [line()];
  return {
    containerNumber: "FD-3-4-5",
    supplierCode: "FACT",
    items,
    charges: { freight: 10, discount: 4 },
    itemsCount: items.length,
    itemsTotal: 100,
    chargesTotal: 6,
    grandTotal: 106,
    ...over,
  };
};

describe("the truck a file names", () => {
  it("reads only the exact container and order numbers of one factory truck", () => {
    expect(parseFactoryTripPoIdentity("MSKU1234567", ["PO-1"])).toEqual({ identity: null, errors: [] });
    expect(parseFactoryTripPoIdentity("FD-3-4-5", ["FDPO-3-4-5"]).errors).toEqual([]);
    expect(parseFactoryTripPoIdentity("FD-3-4-99999999999999999", ["FDPO-3-4-99999999999999999"])).toEqual({
      identity: null,
      errors: ["Factory dispatch PO contains unsafe or invalid numerical identifiers."],
    });
    expect(parseFactoryTripPoIdentity("MSKU1234567", ["FDPO-3-4-5"]).identity).toBeNull();
  });
});

describe("the contents of a truck's file", () => {
  it("accepts a file that adds up and names the articles it found", async () => {
    await withFactoryWorld(async (w) => {
      const { check, items } = await setup(w);
      const article = defined(
        items.find((item) => item.code === "ART-1"),
        "ART-1"
      );
      expect(await check(file())).toMatchObject({
        errors: [],
        goodsTotal: "100.00",
        supplierTotal: "106.00",
        resolvedItems: [{ index: 0, stockItemId: article.id, itemName: "Article 1" }],
      });
      // A sum of binary fractions is the same amount, not an altered one.
      const noisy = file({
        items: [line({ quantity: 3, rate: 0.1, lineTotal: 0.1 + 0.2 })],
        charges: {},
        itemsTotal: 0.1 + 0.2,
        chargesTotal: 0,
        grandTotal: 0.1 + 0.2,
      });
      expect(await check(noisy)).toMatchObject({ errors: [], supplierTotal: "0.30" });
    });
  });

  it("names every wrong line and never prices a file that has one", async () => {
    await withFactoryWorld(async (w) => {
      const { check } = await setup(w);
      const result = await check(
        file({
          itemsCount: 9,
          itemsTotal: 101,
          items: [
            line({ currency: "ZMW" }),
            line({ barcode: "=ART" }),
            line({ barcode: "art-1" }),
            line({ barcode: "art-2", quantity: 1.5 }),
            line({ barcode: "NOPE", supplierCode: undefined, rate: 1.005 }),
            line({ barcode: "", supplierCode: "X" }),
          ],
        })
      );
      expect(result).toMatchObject({ goodsTotal: null, supplierTotal: null });
      const errors = result.errors.join("\n");
      for (const part of [
        "Factory PO item count does not match the signed file.",
        "article ART-1: Factory dispatch export is USD-only",
        "row 2: a valid article code is required",
        "row 3: repeated article code art-1",
        "article art-2: quantity must be a positive whole number",
        'ERP article "art-2" has no exact company-owned stock code/alias; exact code is "ART-2"',
        "article NOPE: Supplier_Code differs across rows or is missing",
        "article NOPE: a positive two-decimal purchase rate and matching line total are required",
        'ERP article "NOPE" has no exact company-owned stock code/alias. Create',
        "article 6: Supplier_Code differs",
        "row 6: a valid article code is required",
        "item total does not match",
      ]) {
        expect(errors).toContain(part);
      }
    });
  });

  it("refuses charges and totals that do not reconcile, and an unnamed supplier", async () => {
    await withFactoryWorld(async (w) => {
      const { check, items } = await setup(w);
      const errorsOf = async (over: Partial<PoImportPreviewContainer>) => (await check(file(over))).errors;
      expect(await errorsOf({ charges: { freight: -5 } })).toEqual([
        "ERP invoice freight must be a nonnegative two-decimal USD amount.",
        "ERP PO invoice charges do not reconcile.",
        "ERP supplier invoice grand total is invalid or inconsistent.",
      ]);
      expect(await errorsOf({ charges: { freight: 6.005 } })).toContain(
        "ERP invoice freight must be a nonnegative two-decimal USD amount."
      );
      expect(await errorsOf({ charges: { freight: Number.NaN } })).toContain(
        "ERP invoice freight must be a nonnegative two-decimal USD amount."
      );
      expect(await errorsOf({ charges: { freight: 10, discount: 4, otherCharges: 1 } })).toEqual([
        "Factory dispatch PO files do not support Other Charges.",
      ]);
      expect(await errorsOf({ grandTotal: 107 })).toEqual([
        "ERP supplier invoice grand total is invalid or inconsistent.",
      ]);
      expect(await errorsOf({ items: [], itemsTotal: 0, chargesTotal: 6, grandTotal: 6 })).toContain(
        "Factory dispatch PO has no article lines."
      );
      const unnamed = await validateFactoryDispatchPoImport(
        w.companyId,
        file({ supplierCode: undefined, items: [line({ supplierCode: undefined })] }),
        undefined,
        items
      );
      expect(unnamed.errors[0]).toBe(
        'ERP selected supplier must exactly match the file Supplier_Code "(missing)" and be active.'
      );
      expect(await check(file({ containerNumber: "MSKU1", items: [line({ poNumber: "PO-1" })] }))).toMatchObject({
        identity: null,
        errors: [],
        supplierTotal: null,
      });
    });
  });
});
