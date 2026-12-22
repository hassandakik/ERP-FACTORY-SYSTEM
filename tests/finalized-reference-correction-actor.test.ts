/**
 * Who a finalized container REF correction is recorded against
 * (server/routes/factory/customer-orders/bale-scanning/finalized-reference-correction.ts)
 * when the session carries only part of the signed-in identity, plus the
 * request refusals for absent reason and expected total. Each case runs in
 * one rolled-back transaction (tests/helpers/rolledBackFactoryApp.ts).
 */
import type { Request } from "express";
import { describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { finalizedInvoice, type FinalizedInvoice } from "./helpers/finalizedInvoiceFixture";
import { applyFinalizedReferenceCorrection } from "../server/routes/factory/customer-orders/bale-scanning/finalized-reference-correction";

type Session = { userId?: string; username?: string };

function request(w: FactoryWorld, inv: FinalizedInvoice, session: Session, body: Record<string, unknown>) {
  return {
    session: { currentCompanyId: w.companyId, ...session },
    body: {
      orderId: inv.orderId,
      expectedTotal: "22.00",
      reason: "Correct physical container loading",
      confirmReturn: true,
      ...body,
    },
  } as Request;
}

async function removeArticleB(w: FactoryWorld, inv: FinalizedInvoice) {
  await w.q("UPDATE customer_order_lines SET qty=1, total_weight=25, price_per_bale=10, total_price=10 WHERE id=$1", [
    inv.lineId,
  ]);
  await w.q("UPDATE customer_order_bales SET article_code='ART-B' WHERE id=$1", [inv.bales[1].orderBaleId]);
  await w.q(
    `INSERT INTO customer_order_lines (order_id, article_code, bale_name, qty, weight_per_bale, total_weight, price_per_bale, total_price, pricing_mode)
     VALUES ($1,'ART-B','Mixed Rags',1,25,25,12,12,'per_bale')`,
    [inv.orderId]
  );
  return { action: "remove", reference: inv.bales[1].reference, expectedQty: 2 };
}

describe("finalized REF correction actor", () => {
  it("records a removal by a session without a user as the admin fallback", () =>
    withFactoryWorld(async (w) => {
      const inv = await finalizedInvoice(w);
      const referenceCorrection = await removeArticleB(w, inv);
      const result = await applyFinalizedReferenceCorrection(request(w, inv, {}, { referenceCorrection }));
      expect(result).toMatchObject({ quantity: 1, revisedTotal: "10.00", snapshotUpdated: true });
      const [removal] = await w.q(
        "SELECT removed_by_user_id, removed_by_username FROM customer_order_bale_removals WHERE order_id=$1",
        [inv.orderId]
      );
      expect(removal).toEqual({ removed_by_user_id: null, removed_by_username: "admin" });
    }));

  it("records an addition by the session user id when no username is present", () =>
    withFactoryWorld(async (w) => {
      const inv = await finalizedInvoice(w);
      const productId = await w.one(
        `INSERT INTO factory_bale_products (company_id, code, article_code, name)
         VALUES ($1,$2,'ART-P','Cotton Mix') RETURNING id`,
        [w.companyId, `${w.tag}-P`]
      );
      const bale = await inv.stockBale({ article_code: null, product_name: null, product_id: productId });
      const result = await applyFinalizedReferenceCorrection(
        request(
          w,
          inv,
          { userId: w.userId },
          { referenceCorrection: { action: "add", reference: bale.ref, expectedQty: 2, unitPrice: "15.00" } }
        )
      );
      expect(result).toMatchObject({ quantity: 3, reference: bale.ref });
      const [loaded] = await w.q("SELECT scanned_by FROM customer_order_bales WHERE order_id=$1 AND bale_id=$2", [
        inv.orderId,
        bale.id,
      ]);
      expect(loaded).toEqual({ scanned_by: w.userId });
    }));

  it.each([
    ["no reason", { reason: null }],
    ["no expected total", { expectedTotal: null }],
  ])("refuses a request with %s", (_label, body) =>
    withFactoryWorld(async (w) => {
      const inv = await finalizedInvoice(w);
      const before = await inv.state();
      const bale = await inv.stockBale();
      await expect(
        applyFinalizedReferenceCorrection(
          request(
            w,
            inv,
            { userId: w.userId, username: w.username },
            {
              ...body,
              referenceCorrection: { action: "add", reference: bale.ref, expectedQty: 2, unitPrice: "11.00" },
            }
          )
        )
      ).rejects.toThrow(/Select the invoice/);
      expect((await inv.state()).order).toEqual(before.order);
    })
  );
});
