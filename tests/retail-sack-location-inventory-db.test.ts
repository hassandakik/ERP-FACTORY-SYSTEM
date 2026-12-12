import { describe, expect, it } from "vitest";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";
import { allocateRetailSackCost } from "../server/services/retail/retail-sack-custody/retailSackCostAllocation.mjs";
import {
  readSackLocationInventory,
  listSackInventoryOptions,
  asSackLocationSource,
  sackLocationQuerySchema,
} from "../server/services/retail/readSackLocationInventory";

function metadata(
  sackId: number,
  supplierId: number,
  locationId: number,
  reference: string,
  cost: string,
  quantity: number,
  mainId?: number
) {
  const item = {
    rowNumber: 2,
    quantity,
    name: "Shirt",
    category: "Clothing",
    brand: "Other / No Brand",
    size: "M",
    color: "Blue",
    sku: "SHIRT",
    barcode: "",
    sellingPrice: 5,
    imageUrls: [],
  };
  const base = { sackId, rowNumber: 2, variantId: 9, barcode: "2000000000001" };
  const batches = mainId
    ? [
        { ...base, locationId, offset: 0, quantity: 80, status: "receiving" },
        { ...base, locationId: mainId, offset: 80, quantity: 100, status: "available" },
        { ...base, locationId: mainId, offset: 180, quantity: 20, status: "sold", saleItemId: 4 },
      ]
    : [{ ...base, locationId, offset: 0, quantity, status: "receiving" }];
  return {
    status: "submitted",
    version: 4,
    supplierId,
    locationId,
    baseTotal: cost,
    sackReference: reference,
    sackCode: "SACK-ID-" + sackId,
    invoiceDate: "2026-12-03",
    quantity,
    contents: [item],
    allocation: allocateRetailSackCost(cost, [item]),
    batches,
  };
}

describe("Phase 5 exact sack location inventory", () => {
  it("rejects malformed filters and incomplete original range coverage", () => {
    expect(sackLocationQuerySchema.safeParse({ locationId: "1", status: "remaining", limit: "50" }).success).toBe(true);
    expect(sackLocationQuerySchema.safeParse({ locationId: "0" }).success).toBe(false);
    expect(sackLocationQuerySchema.safeParse({ status: "pending" }).success).toBe(false);
    const full = metadata(1, 2, 3, "B1", "200", 200, 4);
    expect(asSackLocationSource(1, full).batches).toHaveLength(3);
    expect(() => asSackLocationSource(1, { ...full, batches: full.batches.slice(0, 2) })).toThrow();
  });
  it("reads persisted source ranges, separates legacy receipts and denies foreign filters", () =>
    withFactoryWorld(async (w) => {
      await w.q("UPDATE companies SET company_type='retail' WHERE id=$1", [w.companyId]);
      const supplierId = await w.one(
        "INSERT INTO suppliers(company_id,code,legal_name,email) VALUES($1,$2,'Test supplier','') RETURNING id",
        [w.companyId, w.tag + "SUP"]
      );
      const mainId = await w.one(
        "INSERT INTO locations(company_id,code,name) VALUES($1,$2,'Main location') RETURNING id",
        [w.companyId, w.tag + "MAIN"]
      );
      const insert = async (companyId: number, key: string, type: string, meta: object) => {
        return w.one(
          "INSERT INTO retail_stock_operations(company_id,operation_type,idempotency_key,created_by,metadata) VALUES($1,$2,$3,$4,$5::jsonb) RETURNING id",
          [companyId, type, key, w.userId, JSON.stringify(meta)]
        );
      };
      const a = await insert(w.companyId, w.tag + "-A", "pending_sack", {});
      const b = await insert(w.companyId, w.tag + "-B", "pending_sack", {});
      const set = async (id: number, meta: object) =>
        w.q("UPDATE retail_stock_operations SET metadata=$2::jsonb WHERE id=$1", [id, JSON.stringify(meta)]);
      await set(a, metadata(a, supplierId, w.locationId, "B-A", "200", 200, mainId));
      await set(b, metadata(b, supplierId, w.locationId, "B-B", "150", 50));
      await insert(w.companyId, w.tag + "-pending", "pending_sack", {
        status: "pending",
        supplierId,
        locationId: w.locationId,
      });
      await insert(w.companyId, w.tag + "-legacy", "supplier_purchase", { status: "submitted", sackReference: "B-A" });
      const foreign = await w.one(
        "INSERT INTO companies(code,name,company_type,base_currency) VALUES($1::varchar,$1::text,'retail','USD') RETURNING id",
        [w.tag + "X"]
      );
      const foreignLocation = await w.one(
        "INSERT INTO locations(company_id,code,name) VALUES($1,$2,'Foreign') RETURNING id",
        [foreign, w.tag + "FL"]
      );
      const foreignId = await insert(foreign, w.tag + "-foreign", "pending_sack", {});
      await set(foreignId, metadata(foreignId, supplierId, foreignLocation, "B-A", "500", 500));
      const all = await readSackLocationInventory(w.companyId, {
        companyId: String(w.companyId),
        status: "remaining",
        limit: "1",
      });
      expect(all).toMatchObject({
        total: 3,
        nextOffset: 1,
        legacyStockIncluded: false,
        summary: {
          remainingQuantity: 230,
          remainingValue: "330.000000",
          receivingQuantity: 130,
          availableQuantity: 100,
        },
      });
      expect(all.rows).toHaveLength(1);
      const receiving = await readSackLocationInventory(w.companyId, {
        sackReference: "b-a",
        locationId: String(w.locationId),
        status: "receiving",
      });
      expect(receiving.summary).toMatchObject({ remainingQuantity: 80, remainingValue: "80.000000" });
      const main = await readSackLocationInventory(w.companyId, {
        sackId: String(a),
        locationId: String(mainId),
        status: "all",
      });
      expect(main.summary).toMatchObject({
        remainingQuantity: 100,
        soldQuantity: 20,
        remainingValue: "100.000000",
        soldValue: "20.000000",
      });
      expect(
        main.rows.every(
          (row) => row.sackId === a && row.originalLocationId === w.locationId && row.locationId === mainId
        )
      ).toBe(true);
      expect((await listSackInventoryOptions(w.companyId, { search: "B-A" })).rows.map((row) => row.id)).toEqual([a]);
      expect((await readSackLocationInventory(w.companyId, { sackId: String(foreignId) })).total).toBe(0);
      await expect(readSackLocationInventory(w.companyId, { companyId: String(foreign) })).rejects.toThrow(
        /company changed/
      );
      await expect(readSackLocationInventory(w.companyId, { locationId: String(foreignLocation) })).rejects.toThrow(
        /does not belong/
      );
      expect((await w.q("SELECT count(*)::int n FROM vouchers WHERE company_id=$1", [w.companyId]))[0].n).toBe(0);
    }));
});

describe("Complete filtered inventory exports", () => {
  it("covers every matching sack past the former 500-source limit and keeps screen totals identical", () =>
    withFactoryWorld(async (w) => {
      await w.q("UPDATE companies SET company_type='retail' WHERE id=$1", [w.companyId]);
      const supplierId = await w.one(
        "INSERT INTO suppliers(company_id,code,legal_name,email) VALUES($1,$2,'Sack supplier','') RETURNING id",
        [w.companyId, w.tag + "SUP"]
      );
      const created = await w.q<{ id: number }>(
        `INSERT INTO retail_stock_operations(company_id,operation_type,idempotency_key,created_by,metadata)
      SELECT $1,'pending_sack',$2::text||n,$3,'{}'::jsonb FROM generate_series(1,503) n RETURNING id`,
        [w.companyId, w.tag, w.userId]
      );
      const rows = created.map(({ id }) => ({
        id,
        meta: metadata(id, supplierId, w.locationId, "S-" + id, "1.25", 2),
      }));
      await w.q(
        `UPDATE retail_stock_operations s SET metadata=r.meta FROM jsonb_to_recordset($1::jsonb) AS r(id int,meta jsonb)
      WHERE s.company_id=$2 AND s.id=r.id`,
        [JSON.stringify(rows), w.companyId]
      );
      const filter = { status: "receiving", category: "Clothing", offset: 497, limit: 4 };
      const page = await readSackLocationInventory(w.companyId, filter);
      expect(page.rows).toHaveLength(4);
      expect(page.total).toBe(503);
      expect(page.nextOffset).toBe(501);
      const full = await readSackLocationInventory(w.companyId, filter, { exportAll: true });
      expect(full.rows).toHaveLength(503);
      expect(full.nextOffset).toBeNull();
      expect(full.rows.slice(497, 501)).toEqual(page.rows);
      expect(full.summary).toEqual(page.summary);
      expect(full.summary).toMatchObject({ remainingQuantity: 1006, remainingValue: "628.750000" });
    }));
});
