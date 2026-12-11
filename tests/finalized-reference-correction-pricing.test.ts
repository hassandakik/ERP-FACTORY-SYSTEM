/**
 * Historical pricing of a finalized container REF correction
 * (server/routes/factory/customer-orders/bale-scanning/finalized-reference-correction.ts).
 *
 * Covers the per-bale and per-kg line checks, prices for an article new to
 * the invoice (typed, proforma per-kg, loading-specific extra line), product
 * fallbacks for the article code and name, and removing an article's last
 * REF. Refusals must leave the invoice and stock untouched; accepted
 * corrections are checked against the stored invoice lines and totals.
 */
import type { Response } from "supertest";
import { describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { finalizedInvoice, type FinalizedInvoice } from "./helpers/finalizedInvoiceFixture";

type Step = (
  w: FactoryWorld,
  inv: FinalizedInvoice
) => Promise<{ action: "add" | "remove"; ref: string; unitPrice?: string }>;

async function run(
  step: Step,
  verify: (response: Response, w: FactoryWorld, inv: FinalizedInvoice, before: unknown) => Promise<void>
) {
  await withFactoryWorld(async (w) => {
    const inv = await finalizedInvoice(w);
    const { action, ref, unitPrice } = await step(w, inv);
    const before = await inv.state();
    await verify(await inv.apply(action, ref, { unitPrice }), w, inv, before);
  });
}

const refused =
  (message: RegExp) => async (response: Response, _w: FactoryWorld, inv: FinalizedInvoice, before: unknown) => {
    expect(response.status, JSON.stringify(response.body)).toBe(409);
    expect(response.body.message).toMatch(message);
    expect(await inv.state()).toEqual(before);
  };

async function lines(w: FactoryWorld, orderId: number) {
  return w.q(
    `SELECT article_code, bale_name, qty, total_weight::text AS weight, total_price::text AS total,
    pricing_mode AS mode, price_per_kg::text AS rate FROM customer_order_lines WHERE order_id=$1 ORDER BY id`,
    [orderId]
  );
}

async function proformaFor(
  w: FactoryWorld,
  inv: FinalizedInvoice,
  rows: Array<{ code: string; mode: string; bale: string; kg: string | null }>
) {
  const proformaId = await w.one(
    `INSERT INTO customer_proformas (company_id, customer_id, name, is_active)
    VALUES ($1,$2,'PF',true) RETURNING id`,
    [w.companyId, inv.customerId]
  );
  for (const row of rows) {
    await w.q(
      `INSERT INTO customer_proforma_lines (proforma_id, article_code, product_name, quantity, price_per_bale, price_per_kg, pricing_mode)
      VALUES ($1,$2::varchar,$2::text,5,$3,$4,$5)`,
      [proformaId, row.code, row.bale, row.kg, row.mode]
    );
  }
  await w.q("UPDATE customer_orders SET proforma_id_used=$2 WHERE id=$1", [inv.orderId, proformaId]);
}

describe("existing article line checks", () => {
  it("refuses when loaded REF prices no longer add up to the line", () =>
    run(
      async (w, inv) => {
        await w.q("UPDATE customer_order_bales SET price_used=13 WHERE id=$1", [inv.bales[1].orderBaleId]);
        return { action: "add", ref: (await inv.stockBale()).ref, unitPrice: "11.00" };
      },
      refused(/does not reconcile/)
    ));

  it("refuses an unknown historical pricing mode", () =>
    run(
      async (w, inv) => {
        await w.q("UPDATE customer_order_lines SET pricing_mode='per_ton' WHERE id=$1", [inv.lineId]);
        return { action: "add", ref: (await inv.stockBale()).ref, unitPrice: "11.00" };
      },
      refused(/Unknown historical pricing mode/)
    ));

  it("refuses REFs whose article has no invoice line", () =>
    run(
      async (w, inv) => {
        await w.q("UPDATE customer_order_lines SET article_code='ART-B' WHERE id=$1", [inv.lineId]);
        return { action: "remove", ref: inv.bales[0].reference };
      },
      refused(/no matching invoice line/)
    ));

  it("refuses duplicate lines for one article", () =>
    run(
      async (w, inv) => {
        await w.q("UPDATE customer_order_lines SET qty=1, total_weight=25, total_price=10 WHERE id=$1", [inv.lineId]);
        await w.q(
          `INSERT INTO customer_order_lines (order_id, article_code, bale_name, qty, weight_per_bale, total_weight, price_per_bale, total_price, pricing_mode)
        VALUES ($1,' art-a ','Mixed Rags',1,25,25,12,12,'per_bale')`,
          [inv.orderId]
        );
        return { action: "add", ref: (await inv.stockBale()).ref, unitPrice: "11.00" };
      },
      refused(/Duplicate invoice article lines/)
    ));
});

describe("per-kg lines", () => {
  const perKg = async (w: FactoryWorld, inv: FinalizedInvoice) => {
    await w.q("UPDATE customer_order_lines SET pricing_mode='per_kg', price_per_kg=0.44 WHERE id=$1", [inv.lineId]);
    await w.q("UPDATE customer_order_bales SET price_used=11 WHERE order_id=$1", [inv.orderId]);
  };

  it("refuses a different per-kg rate on an existing line", () =>
    run(
      async (w, inv) => {
        await perKg(w, inv);
        return { action: "add", ref: (await inv.stockBale()).ref, unitPrice: "0.5" };
      },
      refused(/per-kg invoice rates cannot be changed/)
    ));

  it("adds at the line's own rate", () =>
    run(
      async (w, inv) => {
        await perKg(w, inv);
        return { action: "add", ref: (await inv.stockBale()).ref, unitPrice: "0.44" };
      },
      async (response, w, inv) => {
        expect(response.status, JSON.stringify(response.body)).toBe(200);
        expect(response.body).toMatchObject({ quantity: 3, originalTotal: "22.00", revisedTotal: "35.20" });
        expect(await lines(w, inv.orderId)).toEqual([
          expect.objectContaining({ qty: 3, weight: "80.000", total: "35.20", mode: "per_kg" }),
        ]);
      }
    ));
});

describe("articles new to the invoice", () => {
  it("requires a per-bale price when nothing supplies one", () =>
    run(
      async (_w, inv) => ({ action: "add", ref: (await inv.stockBale({ article_code: "ART-N" })).ref }),
      refused(/agreed selling price per bale/)
    ));

  it("refuses a zero-weight REF", () =>
    run(
      async (_w, inv) => ({
        action: "add",
        ref: (await inv.stockBale({ article_code: "ART-N", weight_kg: 0 })).ref,
        unitPrice: "5.00",
      }),
      refused(/Invalid price or physical weight/)
    ));

  it("adds a typed per-bale price as a new line, naming it from the product", () =>
    run(
      async (w, inv) => {
        const productId = await w.one(
          `INSERT INTO factory_bale_products (company_id, code, article_code, name)
        VALUES ($1,$2,'ART-P','Cotton Mix') RETURNING id`,
          [w.companyId, `${w.tag}-P`]
        );
        return {
          action: "add",
          ref: (await inv.stockBale({ article_code: null, product_name: null, product_id: productId })).ref,
          unitPrice: "15.00",
        };
      },
      async (response, w, inv) => {
        expect(response.status, JSON.stringify(response.body)).toBe(200);
        expect(response.body).toMatchObject({ quantity: 3, revisedTotal: "37.00" });
        expect((await lines(w, inv.orderId))[1]).toEqual(
          expect.objectContaining({
            article_code: "ART-P",
            bale_name: "Cotton Mix",
            qty: 1,
            total: "15.00",
            mode: "per_bale",
            rate: null,
          })
        );
      }
    ));

  it("prices from the linked proforma's per-kg rate", () =>
    run(
      async (w, inv) => {
        await proformaFor(w, inv, [{ code: "ART-N", mode: "per_kg", bale: "0", kg: "0.5" }]);
        return { action: "add", ref: (await inv.stockBale({ article_code: "art-n", product_name: null })).ref };
      },
      async (response, w, inv) => {
        expect(response.status, JSON.stringify(response.body)).toBe(200);
        expect(response.body.revisedTotal).toBe("37.00");
        // No line, bale or product name: the new line is named after its article.
        expect((await lines(w, inv.orderId))[1]).toEqual(
          expect.objectContaining({
            bale_name: "art-n",
            qty: 1,
            total: "15.00",
            mode: "per_kg",
            rate: "0.500000",
          })
        );
      }
    ));

  it("refuses a proforma pricing mode it cannot apply", () =>
    run(
      async (w, inv) => {
        await proformaFor(w, inv, [{ code: "ART-N", mode: "per_ton", bale: "9", kg: null }]);
        return { action: "add", ref: (await inv.stockBale({ article_code: "ART-N" })).ref };
      },
      refused(/^Unknown pricing mode/)
    ));

  it("requires a confirmed per-kg price when the proforma has none", () =>
    run(
      async (w, inv) => {
        await proformaFor(w, inv, [{ code: "ART-N", mode: "per_kg", bale: "0", kg: null }]);
        return { action: "add", ref: (await inv.stockBale({ article_code: "ART-N" })).ref };
      },
      refused(/confirmed price per kg/)
    ));

  it("refuses an article priced twice on the proforma", () =>
    run(
      async (w, inv) => {
        await proformaFor(w, inv, [
          { code: "ART-N", mode: "per_bale", bale: "9", kg: null },
          { code: "art-n", mode: "per_bale", bale: "8", kg: null },
        ]);
        return { action: "add", ref: (await inv.stockBale({ article_code: "ART-N" })).ref };
      },
      refused(/Multiple proforma prices/)
    ));

  it("prefers a single loading-specific price and refuses two", async () => {
    const extra = (count: number) => async (w: FactoryWorld, inv: FinalizedInvoice) => {
      await proformaFor(w, inv, [{ code: "ART-N", mode: "per_kg", bale: "0", kg: "0.5" }]);
      for (let i = 0; i < count; i += 1) {
        // Unique on the raw code; the route matches trimmed, case-insensitive codes.
        await w.q(
          `INSERT INTO customer_order_extra_expected_lines (company_id, order_id, article_code, product_name, expected_qty, price_per_bale)
          VALUES ($1,$2,$3,'New',1,$4)`,
          [w.companyId, inv.orderId, i === 0 ? "ART-N" : " art-n", 9 + i]
        );
      }
      return { action: "add" as const, ref: (await inv.stockBale({ article_code: "ART-N" })).ref };
    };
    await run(extra(1), async (response, w, inv) => {
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      expect((await lines(w, inv.orderId))[1]).toEqual(expect.objectContaining({ total: "9.00", mode: "per_bale" }));
    });
    await run(extra(2), refused(/Multiple loading-specific prices/));
  });
});

describe("removing an article's last REF", () => {
  it("deletes the emptied line and reduces the invoice", () =>
    run(
      async (w, inv) => {
        await w.q(
          "UPDATE customer_order_lines SET qty=1, total_weight=25, price_per_bale=10, total_price=10 WHERE id=$1",
          [inv.lineId]
        );
        await w.q("UPDATE customer_order_bales SET article_code='ART-B' WHERE id=$1", [inv.bales[1].orderBaleId]);
        await w.q(
          `INSERT INTO customer_order_lines (order_id, article_code, bale_name, qty, weight_per_bale, total_weight, price_per_bale, total_price, pricing_mode)
        VALUES ($1,'ART-B','Mixed Rags',1,25,25,12,12,'per_bale')`,
          [inv.orderId]
        );
        return { action: "remove", ref: inv.bales[1].reference };
      },
      async (response, w, inv) => {
        expect(response.status, JSON.stringify(response.body)).toBe(200);
        expect(response.body).toMatchObject({ quantity: 1, revisedTotal: "10.00" });
        expect(await lines(w, inv.orderId)).toEqual([
          expect.objectContaining({ article_code: "ART-A", qty: 1, total: "10.00" }),
        ]);
        const [bale] = await w.q("SELECT status FROM factory_bales WHERE id=$1", [inv.bales[1].baleId]);
        expect(bale.status).toBe("IN_STOCK");
        const removals = await w.q("SELECT reference_number FROM customer_order_bale_removals WHERE order_id=$1", [
          inv.orderId,
        ]);
        expect(removals).toEqual([{ reference_number: inv.bales[1].reference }]);
      }
    ));
});
