import { describe, expect, it } from "vitest";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";
import { db } from "../server/db";
import { companyBusinessDate } from "../server/services/accounting/companyBusinessDate";
import { postRetailSupplierPurchase } from "../server/services/retail/retail-supplier-purchase/retailSupplierPurchaseService";
import {
  getRetailSupplierPurchaseDetail,
  listRetailSupplierPurchases,
} from "../server/services/retail/retailSupplierPurchaseHistory";
import { parseRetailReceiptFilters } from "../server/services/retail/retailReceiptFilters";
import { buildRetailSupplierReceiptLabelItems } from "../client/src/pages/retail/retailSupplierReceiptLabels";
import { defined } from "@shared/defined";

describe("Retail sack receipts and receipt provenance", () => {
  it("rejects invalid and reversed dates without widening the filter", () => {
    expect(() => parseRetailReceiptFilters({ receivedFrom: "2026-02-30" })).toThrow("Invalid receipt date");
    expect(() => parseRetailReceiptFilters({ receivedFrom: "2026-11-28", receivedTo: "2026-11-27" })).toThrow(
      "Receipt date range is reversed"
    );
    expect(() => parseRetailReceiptFilters({ sack: ["A", "B"] })).toThrow("Invalid sack reference");
    expect(parseRetailReceiptFilters({ receivedFrom: "2026-11-27", sack: " SACK-001 " })).toMatchObject({
      receivedFrom: "2026-11-27",
      sack: "SACK-001",
    });
  });

  it("records sacks atomically, preserves exact received quantities for printing and filters exact variants", () =>
    withFactoryWorld(async (w) => {
      await w.q("UPDATE companies SET company_type = 'retail' WHERE id = $1", [w.companyId]);
      const today = await companyBusinessDate(w.companyId, db);
      const previous = new Date(today + "T00:00:00.000Z");
      previous.setUTCDate(previous.getUTCDate() - 1);
      const yesterday = previous.toISOString().slice(0, 10);
      await w.q(
        "INSERT INTO retail_inventory_openings(company_id,opening_date,sub_ledger_value,ledger_balance_before,amount,plan_hash,applied_by) VALUES($1,$2,0,0,0,'hash',$3)",
        [w.companyId, yesterday, w.userId]
      );
      const supplierId = await w.one(
        "INSERT INTO suppliers(company_id,code,legal_name,email,active) VALUES($1,$2,'Vendor','v@x.test',true) RETURNING id",
        [w.companyId, w.tag + "-SUP"]
      );
      const actor = { userId: w.userId, username: w.username };
      const base = {
        supplierId,
        locationId: w.locationId,
        lines: [
          {
            rowNumber: 2,
            name: "Sack Shirt",
            category: "Shirts",
            brand: "Sack Brand",
            color: "Red",
            size: "S",
            quantity: 2,
            costPrice: 5,
            sellingPrice: 20,
            sku: "",
            barcode: "",
            imageUrls: [],
          },
        ],
      };
      const firstInput = {
        ...base,
        idempotencyKey: w.tag + "-sack-a-00001",
        invoiceReference: "INV-A",
        sackReference: "A-001",
        invoiceDate: yesterday,
      };
      const first = await postRetailSupplierPurchase(w.companyId, actor, firstInput);
      expect(first.sackCode).toBe("SACK-ID-" + first.operationId);
      expect(first.sackReference).toBe("A-001");
      expect(await postRetailSupplierPurchase(w.companyId, actor, firstInput)).toEqual({ ...first, replayed: true });
      await expect(
        postRetailSupplierPurchase(w.companyId, actor, {
          ...firstInput,
          idempotencyKey: w.tag + "-sack-dup-0001",
          invoiceReference: "INV-DUP",
          sackReference: "a-001",
        })
      ).rejects.toThrow("Sack reference already received");
      await expect(
        postRetailSupplierPurchase(w.companyId, actor, { ...firstInput, sackReference: "CHANGED" })
      ).rejects.toThrow("Request ID was already used");
      const second = await postRetailSupplierPurchase(w.companyId, actor, {
        ...base,
        idempotencyKey: w.tag + "-sack-b-00001",
        invoiceReference: "INV-B",
        sackReference: "",
        invoiceDate: today,
        lines: [
          { ...base.lines[0], quantity: 3 },
          { ...base.lines[0], rowNumber: 3, color: "Blue", size: "L", quantity: 4 },
        ],
      });
      expect(second.sackCode).toBe("SACK-ID-" + second.operationId);
      expect(second.items[0].variantId).toBe(first.items[0].variantId);
      expect(second.items[0].barcode).toBe(first.items[0].barcode);
      const history = await listRetailSupplierPurchases(w.companyId, {
        receivedFrom: yesterday,
        receivedTo: yesterday,
      });
      expect(history.rows.map((row) => row.operationId)).toEqual([first.operationId]);
      expect((await listRetailSupplierPurchases(w.companyId, { sack: "a-001" })).rows[0]?.operationId).toBe(
        first.operationId
      );
      expect(
        (await listRetailSupplierPurchases(w.companyId, { sack: defined(second.sackCode, "second.sackCode") })).rows[0]
          ?.operationId
      ).toBe(second.operationId);
      const detail = defined(await getRetailSupplierPurchaseDetail(w.companyId, first.operationId), "detail");
      expect(detail).toMatchObject({ sackReference: "A-001", reprintAllowed: true, totalUnits: 2 });
      expect(detail.items[0]).toMatchObject({ quantity: 2, currentStockUnits: 5 });
      expect(buildRetailSupplierReceiptLabelItems(detail.items, []).map((item) => item.receivedQuantity)).toEqual([2]);
      const list = (query: Record<string, string>) => w.agent.get("/api/retail/products-page").query(query);
      const red = await list({ sack: "A-001", receivedTo: yesterday, stockStatus: "in" });
      expect(red.status, red.text).toBe(200);
      expect(red.body.total).toBe(1);
      expect(red.body.items[0].variants.map((v: { id: number }) => v.id)).toEqual([first.items[0].variantId]);
      expect((await list({ sack: "A-001", color: "blue" })).body.total).toBe(0);
      expect((await list({ sack: "A-001", receivedFrom: today })).body.total).toBe(0);
      const facets = await w.agent.get("/api/retail/catalog-facets").query({ scope: "inventory", sack: "A-001" });
      expect(facets.status, facets.text).toBe(200);
      expect(facets.body.colors).toEqual(["Red"]);
      const historyResponse = await w.agent
        .get("/api/retail/supplier-import/history")
        .query({ sack: "A-001", receivedTo: yesterday });
      expect(historyResponse.status, historyResponse.text).toBe(200);
      expect(historyResponse.body.rows.map((row: { operationId: number }) => row.operationId)).toEqual([
        first.operationId,
      ]);
      const other = await w.one("INSERT INTO companies(code,name,company_type) VALUES($1,$2,'retail') RETURNING id", [
        w.tag + "-OTHER",
        "Other Retail",
      ]);
      expect(await getRetailSupplierPurchaseDetail(other, first.operationId)).toBeNull();
      expect((await listRetailSupplierPurchases(other, { sack: "A-001" })).rows).toEqual([]);
    }));
});
