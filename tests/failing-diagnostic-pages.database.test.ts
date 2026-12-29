/** Pages that answered with a server error, or passed the statement limit, on the live data. */
import { describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { ok } from "./helpers/routeReplies";

const bale = (w: FactoryWorld, n: number, article: string, extra: { arabic?: string; deleted?: boolean } = {}) =>
  w.one(
    `INSERT INTO factory_bales (company_id, reference_number, status, article_code, product_name_ar, deleted_at)
     VALUES ($1,$2,'RESERVED_FOR_ORDER',$3,$4,$5) RETURNING id`,
    [w.companyId, `${w.tag}-${n}`, article, extra.arabic ?? null, extra.deleted ? "2026-06-01" : null]
  );

describe("pages that failed on the live data", () => {
  it("open the raw-stock diagnostics when a mix used more than a supplier has", () =>
    withFactoryWorld(async (w) => {
      const supplierId = await w.one(
        "INSERT INTO factory_suppliers (company_id, name, current_raw_material_cost_per_kg_usd) VALUES ($1,'Ahead','0.5') RETURNING id",
        [w.companyId]
      );
      const mixId = await w.one(
        "INSERT INTO factory_mix_batches (company_id, batch_code, status) VALUES ($1,$2,'COMPLETED') RETURNING id",
        [w.companyId, `${w.tag}-M`]
      );
      await w.q(
        "INSERT INTO factory_mix_batch_sources (mix_batch_id, source_type, supplier_id, weight_kg) VALUES ($1,'RAW',$2,'40')",
        [mixId, supplierId]
      );

      const rates = await ok(w, "get", "/api/factory/raw-stock/diagnostics/locked-rates");
      expect(rates.find((row: { supplierId: number }) => row.supplierId === supplierId)).toMatchObject({
        remainingKg: -40,
        displayedValue: "-20.00",
        expectedValue: "-20.00",
        difference: "0.00",
      });
      const fx = await ok(w, "get", "/api/factory/suppliers/fx-diagnostic");
      expect(fx.reconciliation).toBeTruthy();
    }));

  it("add up what is still expected per order and article in the allocation summary", () =>
    withFactoryWorld(async (w) => {
      const customerId = await w.one(
        "INSERT INTO customers (company_id, code, legal_name) VALUES ($1,'C','Customer') RETURNING id",
        [w.companyId]
      );
      const proformaId = await w.one(
        "INSERT INTO customer_proformas (company_id, customer_id, name) VALUES ($1,$2,'P') RETURNING id",
        [w.companyId, customerId]
      );
      const order = (status: string) =>
        w.one(
          `INSERT INTO customer_orders (company_id, customer_id, order_date, status, proforma_id_used)
           VALUES ($1,$2,'2026-06-01',$3,$4) RETURNING id`,
          [w.companyId, customerId, status, proformaId]
        );
      const [loading, draft, finished] = [await order("LOADING"), await order("DRAFT"), await order("FINALIZED")];
      const expectLine = (orderId: number, article: string, qty: number) =>
        w.q(
          "INSERT INTO customer_order_expected_lines (order_id, company_id, article_code, expected_qty) VALUES ($1,$2,$3,$4)",
          [orderId, w.companyId, article, qty]
        );
      const load = async (orderId: number, n: number, article: string, deleted = false) => {
        const baleId = await bale(w, n, article, { deleted });
        await w.q(
          `INSERT INTO customer_order_bales (order_id, bale_id, bale_reference, location_id, price_used, weight)
           VALUES ($1,$2,$3,$4,'1','45')`,
          [orderId, baleId, `${w.tag}-${n}`, w.locationId]
        );
      };
      await expectLine(loading, "A", 5);
      await expectLine(loading, "B", 1);
      await expectLine(draft, "A", 4);
      await expectLine(finished, "A", 100);
      await load(loading, 1, "A");
      await load(loading, 2, "A");
      await load(loading, 3, "A", true);
      // One more than ordered: it must not reduce what the other articles still need.
      await load(loading, 4, "B");
      await load(loading, 5, "B");

      const summary = await ok(w, "get", "/api/factory/v5/stock-allocation/summary");
      expect(summary).toEqual({ stockAvailable: 4, totalLoaded: 4, expectedToLoad: 7, freeToPromise: -7 });
    }));

  it("count only the records without an Arabic name", () =>
    withFactoryWorld(async (w) => {
      await w.q(
        `INSERT INTO factory_bale_products (company_id, code, name, article_code, name_ar)
         VALUES ($1,'A','Shirts','A','قمصان'), ($1,'B','Shoes','B',NULL)`,
        [w.companyId]
      );
      await bale(w, 1, "A");
      await bale(w, 2, "B");
      await bale(w, 3, "NONE");
      await bale(w, 4, "A", { arabic: "قمصان" });

      const plan = await ok(w, "get", "/api/factory/bilingual-snapshots/diagnose");
      expect(plan.targets.find((row: { table: string }) => row.table === "factory_bales")).toMatchObject({
        missing: 3,
        resolvable: 1,
        orphaned: 2,
        finalized: 0,
      });
    }));

  it("say that a cost repair run does not exist", () =>
    withFactoryWorld(async (w) => {
      const developer = await w.agentFor("Developer");
      for (const page of ["preview", "verify"]) {
        const reply = await developer.get(`/api/admin/repair/historical-sales-cost/999999999/partial-apply/${page}`);
        expect([reply.status, reply.body.code]).toEqual([
          404,
          page === "preview" ? "HSCR_RUN_NOT_FOUND" : "HSCR_PARTIAL_APPLY_NOT_FOUND",
        ]);
      }
    }));
});
