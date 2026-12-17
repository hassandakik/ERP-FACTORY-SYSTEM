/**
 * Request defaults and actor attribution of the finalized container REF
 * correction
 * (server/routes/factory/customer-orders/bale-scanning/finalized-reference-correction.ts).
 *
 * Missing reason / expected total are refused through HTTP. The actor
 * fallbacks (user id without a username, or neither: a system session) cannot
 * be produced by a logged-in agent, so those cases call the correction
 * directly with a request double inside the same rolled-back factory world.
 */
import { describe, expect, it } from "vitest";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";
import { finalizedInvoice } from "./helpers/finalizedInvoiceFixture";
import { makeRequest } from "./helpers/readMicrocacheFakes";
import { applyFinalizedReferenceCorrection } from "../server/routes/factory/customer-orders/bale-scanning/finalized-reference-correction";

const reason = "Correct physical container loading";

describe("missing request fields", () => {
  it.each([
    ["no reason", { reason: undefined }],
    ["no expected total", { expectedTotal: undefined }],
  ])("refuses a correction with %s and leaves the invoice untouched", async (_label, body) => {
    await withFactoryWorld(async (w) => {
      const inv = await finalizedInvoice(w);
      const bale = await inv.stockBale();
      const before = await inv.state();
      const response = await inv.apply("add", bale.ref, { unitPrice: "11.00", body });
      expect(response.status, JSON.stringify(response.body)).toBe(409);
      expect(response.body.message).toMatch(/Select the invoice/);
      expect(await inv.state()).toEqual(before);
    });
  });
});

describe("actor attribution", () => {
  it("records a removal by a session with no user as the admin actor and no user id", async () => {
    await withFactoryWorld(async (w) => {
      const inv = await finalizedInvoice(w);
      const result = await applyFinalizedReferenceCorrection(
        makeRequest({
          method: "POST",
          body: {
            orderId: inv.orderId,
            expectedTotal: "22.00",
            reason,
            confirmReturn: true,
            referenceCorrection: { action: "remove", reference: inv.bales[0].reference, expectedQty: 2 },
          },
          session: { factoryCompanyId: w.companyId },
        })
      );
      expect(result).toMatchObject({
        reference: inv.bales[0].reference,
        quantity: 1,
        originalTotal: "22.00",
        revisedTotal: "12.00",
        snapshotUpdated: true,
      });
      const removals = await w.q(
        "SELECT removed_by_user_id, removed_by_username FROM customer_order_bale_removals WHERE order_id=$1",
        [inv.orderId]
      );
      expect(removals).toEqual([{ removed_by_user_id: null, removed_by_username: "admin" }]);
      const [bale] = await w.q("SELECT status FROM factory_bales WHERE id=$1", [inv.bales[0].baleId]);
      expect(bale.status).toBe("IN_STOCK");
    });
  });

  it("credits an added REF to the user id when the session has no username", async () => {
    await withFactoryWorld(async (w) => {
      const inv = await finalizedInvoice(w);
      const bale = await inv.stockBale();
      const result = await applyFinalizedReferenceCorrection(
        makeRequest({
          method: "POST",
          body: {
            orderId: inv.orderId,
            expectedTotal: "22.00",
            reason,
            confirmReturn: true,
            referenceCorrection: { action: "add", reference: bale.ref, expectedQty: 2, unitPrice: "11.00" },
          },
          session: { currentCompanyId: w.companyId, userId: w.userId },
        })
      );
      expect(result).toMatchObject({ reference: bale.ref, quantity: 3, revisedTotal: "33.00" });
      const [loaded] = await w.q("SELECT scanned_by FROM customer_order_bales WHERE order_id=$1 AND bale_id=$2", [
        inv.orderId,
        bale.id,
      ]);
      expect(loaded.scanned_by).toBe(w.userId);
    });
  });
});
