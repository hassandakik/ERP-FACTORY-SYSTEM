/**
 * Product edits copy the Arabic name to that product's open snapshots, and bulk
 * worker/date edits fill missing names only on the bales they changed.
 */
import { describe, expect, it } from "vitest";
import { propagateFactoryArabicCatalogChange } from "../server/services/bilingual-snapshot/factoryBilingualSnapshotService";
import { asStoredEvidence } from "./helpers/money99aVoucher";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

async function seed(w: FactoryWorld) {
  const other = await w.one("INSERT INTO companies(code,name) VALUES ($1,'Other') RETURNING id", [`${w.tag}O`]);
  const product = (code: string, arabic: string | null, company = w.companyId) =>
    w.one(
      `INSERT INTO factory_bale_products (company_id, code, article_code, name, name_ar) VALUES ($1,$2::text,$2::text,'Coats',$3) RETURNING id`,
      [company, code, arabic]
    );
  const bale = (
    ref: string,
    productId: number | null,
    article: string | null,
    arabic: string | null,
    company = w.companyId
  ) =>
    w.one(
      `INSERT INTO factory_bales (company_id, reference_number, status, stock_entry_date, product_id, article_code, product_name_ar)
       VALUES ($1,$2,'IN_STOCK','2026-06-01',$3,$4,$5) RETURNING id`,
      [company, `${w.tag}-${ref}`, productId, article, arabic]
    );
  const arabicOf = async (ids: Record<string, number>) => {
    const rows = await w.q<{ id: number; ar: string | null }>(
      "SELECT id, product_name_ar AS ar FROM factory_bales WHERE id = ANY($1::int[])",
      [Object.values(ids)]
    );
    const byId = new Map(rows.map((row) => [row.id, row.ar]));
    return Object.fromEntries(Object.entries(ids).map(([name, id]) => [name, byId.get(id)]));
  };
  return { other, product, bale, arabicOf };
}

describe("factory bilingual snapshot propagation", () => {
  it("rewrites the product's own snapshots, matched by id or unlinked article code, and no others", () =>
    withFactoryWorld(async (w) => {
      const { other, product, bale, arabicOf } = await seed(w);
      const coats = await product("CT-1", "معاطف");
      const shirts = await product("SH-1", "قمصان");
      const ids = {
        linked: await bale("1", coats, "SH-1", "قديم"),
        linkedCurrent: await bale("2", coats, "CT-1", "معاطف"),
        unlinkedSameArticle: await bale("3", null, " ct-1 ", null),
        otherProductSameArticle: await bale("4", shirts, "CT-1", "قديم"),
        unlinkedOtherArticle: await bale("5", null, "CT-2", "قديم"),
        noArticle: await bale("6", null, null, null),
        otherCompany: await bale("7", null, "CT-1", "قديم", other),
      };
      const customer = await w.one(
        "INSERT INTO customers (company_id, code, legal_name) VALUES ($1,$2,'Buyer') RETURNING id",
        [w.companyId, w.tag]
      );
      const order = await w.one(
        "INSERT INTO customer_orders (company_id, customer_id, order_date) VALUES ($1,$2,'2026-06-01') RETURNING id",
        [w.companyId, customer]
      );
      const line = (baleId: number, article: string) =>
        w.one(
          `INSERT INTO customer_order_bales (order_id, bale_id, bale_reference, location_id, price_used, weight, article_code, bale_name_ar)
           VALUES ($1,$2,$3,$4,1,1,$5,'قديم') RETURNING id`,
          [order, baleId, `L${baleId}`, w.locationId, article]
        );
      const lines = [
        await line(ids.linked, "SH-1"),
        await line(ids.unlinkedSameArticle, "CT-1"),
        await line(ids.otherProductSameArticle, "CT-1"),
      ];

      const result = await propagateFactoryArabicCatalogChange(w.companyId, coats);
      expect(result.byTable).toMatchObject({ factory_bales: 2, customer_order_bales: 2 });
      expect(await arabicOf(ids)).toEqual({
        linked: "معاطف",
        linkedCurrent: "معاطف",
        unlinkedSameArticle: "معاطف",
        otherProductSameArticle: "قديم",
        unlinkedOtherArticle: "قديم",
        noArticle: null,
        otherCompany: "قديم",
      });
      const names = await w.q(
        "SELECT bale_name_ar AS ar FROM customer_order_bales WHERE id = ANY($1::int[]) ORDER BY id",
        [lines]
      );
      expect(names.map((row) => row.ar)).toEqual(["معاطف", "معاطف", "قديم"]);
      expect((await propagateFactoryArabicCatalogChange(w.companyId, coats)).updated).toBe(0);
    }));

  it("skips the loading bales a posted dispatch trip has locked and still updates the open ones", () =>
    withFactoryWorld(async (w) => {
      const { product, bale } = await seed(w);
      const coats = await product("CT-1", "معاطف");
      const customer = await w.one(
        "INSERT INTO customers (company_id, code, legal_name) VALUES ($1,$2,'Buyer') RETURNING id",
        [w.companyId, w.tag]
      );
      const orderWithBale = async (ref: string) => {
        const order = await w.one(
          "INSERT INTO customer_orders (company_id, customer_id, order_date) VALUES ($1,$2,'2026-06-01') RETURNING id",
          [w.companyId, customer]
        );
        const line = await w.one(
          `INSERT INTO customer_order_bales (order_id, bale_id, bale_reference, location_id, price_used, weight, article_code, bale_name_ar)
           VALUES ($1,$2,$3,$4,1,1,'CT-1','قديم') RETURNING id`,
          [order, await bale(ref, coats, "CT-1", "قديم"), ref, w.locationId]
        );
        return { order, line };
      };
      const locked = await orderWithBale("1");
      const open = await orderWithBale("2");
      await asStoredEvidence(w, () =>
        w.q(
          `INSERT INTO factory_dispatch_trip_financials (company_id, dispatch_id, order_id, status, closure_history_id,
           snapshot_revision, posting_revision, source_fingerprint, manifest_fingerprint, posted_at)
         VALUES ($1,1,$2,'POSTED',1,1,1,repeat('a',64),repeat('b',64),now())`,
          [w.companyId, locked.order]
        )
      );

      const result = await propagateFactoryArabicCatalogChange(w.companyId, coats);
      expect(result.byTable).toMatchObject({ factory_bales: 2, customer_order_bales: 1 });
      const names = await w.q(
        "SELECT bale_name_ar AS ar FROM customer_order_bales WHERE id = ANY($1::int[]) ORDER BY id",
        [[locked.line, open.line]]
      );
      expect(names.map((row) => row.ar)).toEqual(["قديم", "معاطف"]);
    }));

  it("copies nothing for a product without an Arabic name, a deleted one or one of another company", () =>
    withFactoryWorld(async (w) => {
      const { other, product, bale, arabicOf } = await seed(w);
      const blank = await product("BL-1", "  ");
      const deleted = await product("DE-1", "محذوف");
      await w.q("UPDATE factory_bale_products SET deleted_at = now() WHERE id = $1", [deleted]);
      const foreign = await product("FO-1", "أجنبي", other);
      const ids = {
        blank: await bale("1", blank, "BL-1", "قديم"),
        deleted: await bale("2", deleted, "DE-1", "قديم"),
        foreign: await bale("3", foreign, "FO-1", "قديم"),
      };
      for (const id of [blank, deleted, foreign]) {
        expect((await propagateFactoryArabicCatalogChange(w.companyId, id)).updated).toBe(0);
      }
      expect(await arabicOf(ids)).toEqual({ blank: "قديم", deleted: "قديم", foreign: "قديم" });
    }));

  it("fills missing names only on the bales a bulk worker or date edit lists", () =>
    withFactoryWorld(async (w) => {
      const { product, bale, arabicOf } = await seed(w);
      const coats = await product("CT-1", "معاطف");
      const worker = await w.one(
        "INSERT INTO factory_workers (company_id, full_name) VALUES ($1,'Amina') RETURNING id",
        [w.companyId]
      );
      const ids = {
        worker: await bale("1", coats, "CT-1", null),
        date: await bale("2", coats, "CT-1", null),
        kept: await bale("3", coats, "CT-1", "اسم قديم"),
        unlisted: await bale("4", coats, "CT-1", null),
      };
      await w.agent
        .patch("/api/factory/bales/bulk-assign-worker")
        .send({ baleIds: [ids.worker, ids.kept], workerId: worker })
        .expect(200);
      expect(await arabicOf(ids)).toEqual({ worker: "معاطف", date: null, kept: "اسم قديم", unlisted: null });
      await w.agent
        .patch("/api/factory/bales/bulk-date")
        .send({ ids: [ids.date], stockEntryDate: "2026-06-02" })
        .expect(200);
      expect(await arabicOf(ids)).toEqual({ worker: "معاطف", date: "معاطف", kept: "اسم قديم", unlisted: null });
    }));
});
