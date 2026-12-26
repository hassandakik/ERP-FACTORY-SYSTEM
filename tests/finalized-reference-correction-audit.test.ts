import { expect, it } from "vitest";
import type { Request } from "express";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";
import { finalizedInvoice } from "./helpers/finalizedInvoiceFixture";
import { applyFinalizedReferenceCorrection as apply } from "../server/routes/factory/customer-orders/bale-scanning/finalized-reference-correction";

it("refuses missing evidence without changing invoice or stock", async () => {
  await withFactoryWorld(async (w) => {
    const inv = await finalizedInvoice(w);
    const before = await inv.state();
    for (const body of [{ reason: null }, { expectedTotal: null }]) {
      const response = await inv.apply("remove", inv.bales[0].reference, { body });
      expect(response.status).toBe(409);
      expect(await inv.state()).toEqual(before);
    }
  });
});
it.each(["user", "username", "neither"])(
  "keeps removal attribution and reconciles the frozen invoice with %s available",
  async (identity) => {
    await withFactoryWorld(async (w) => {
      const inv = await finalizedInvoice(w);
      const { reference, baleId: id } = inv.bales[0];
      const userId = identity === "user" ? w.userId : undefined;
      const username = identity === "username" ? w.username : undefined;
      const request = {
        originalUrl: "/api/factory/finalized-sale-returns/apply",
        session: { factoryCompanyId: w.companyId, userId, username },
        body: {
          orderId: inv.orderId,
          reason: "Physical stock returned",
          confirmReturn: true,
          expectedTotal: "22.00",
          referenceCorrection: { action: "remove", reference, expectedQty: 2 },
        },
      } as Request;
      const result = await apply(request);
      expect(result).toMatchObject({
        reference,
        quantity: 1,
        originalTotal: "22.00",
        revisedTotal: "12.00",
        snapshotUpdated: true,
      });
      const state = await inv.state();
      expect(state.loaded).toHaveLength(1);
      expect(state.stock).toContainEqual({ id, status: "IN_STOCK" });
      const removals = await w.q(
        "SELECT removed_by_user_id,removed_by_username FROM customer_order_bale_removals WHERE order_id=$1 AND reference_number=$2",
        [inv.orderId, reference]
      );
      expect(removals).toEqual([
        { removed_by_user_id: userId ?? null, removed_by_username: username ?? userId ?? "admin" },
      ]);
    });
  }
);
