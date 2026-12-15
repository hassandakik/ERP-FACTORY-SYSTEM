import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import {
  addCharge,
  closedTrip,
  dispatchBase,
  financialPreview,
  finalizeTrip,
  ledger,
  loadingWithBales,
  postedTrip,
} from "./helpers/dispatchFlowFixture";
import { defined } from "@shared/defined";

async function reversedTrip(w: FactoryWorld, orderId: number, reference: string, internalExpense = false) {
  const dispatchId = await closedTrip(w, orderId, [reference]);
  if (internalExpense) {
    const ledgerAccountId = await ledger(w, "HAUL", "Expense");
    const offsetLedgerAccountId = await ledger(w, "PAY", "Liability");
    const added = await addCharge(w, orderId, dispatchId, {
      name: "Cancelled truck haulage",
      kind: "INTERNAL",
      amount: "12.50",
      ledgerAccountId,
      offsetLedgerAccountId,
    });
    expect(added.status, added.text).toBe(201);
  }
  const preview = await financialPreview(w, orderId, dispatchId);
  const posted = await finalizeTrip(w, orderId, dispatchId, {
    confirm: true,
    sourceFingerprint: defined(preview.source, "preview.source").sourceFingerprint,
    chargeFingerprint: preview.chargeFingerprint,
  });
  expect(posted.status, posted.text).toBe(200);
  const url = `${dispatchBase(orderId)}/${dispatchId}`;
  const reversed = await w.agent.post(`${url}/financial-reverse`).send({
    confirm: true,
    reason: "Customer refused this truck before departure",
  });
  expect(reversed.status, reversed.text).toBe(200);
  const reopened = await w.agent.post(`${url}/reopen`).send({ reason: "Reopen the reversed truck for cancellation" });
  expect(reopened.status, reopened.text).toBe(200);
  return dispatchId;
}

async function archivePhysicalTrip(w: FactoryWorld, dispatchId: number) {
  // Isolate the active read models from the cancellation endpoint, which has
  // its own real reverse/reopen/cancel and immutable-history regression tests.
  await w.q(
    `UPDATE factory_loading_dispatch_scans
        SET removed_at = NOW(), removed_by_user_id = $2, removal_reason = 'Archived reversed truck'
      WHERE dispatch_id = $1 AND removed_at IS NULL`,
    [dispatchId, w.userId]
  );
  await w.q(`UPDATE factory_loading_dispatches SET status = 'CANCELLED' WHERE id = $1`, [dispatchId]);
}

async function summaries(w: FactoryWorld, orderId: number) {
  const reconciliation = await w.agent.get(`${dispatchBase(orderId)}/order-reconciliation`);
  expect(reconciliation.status, reconciliation.text).toBe(200);
  const overview = await w.agent.get(`${dispatchBase(orderId)}/order-overview`);
  expect(overview.status, overview.text).toBe(200);
  return { reconciliation: reconciliation.body, overview: overview.body };
}

describe("cancelled reversed dispatches in active order summaries", () => {
  it("reconciles a replacement trip without counting the archived trip or its reversed internal charges", async () => {
    await withFactoryWorld(async (w) => {
      const { orderId, bales } = await loadingWithBales(w, ["100.00"]);
      const archivedId = await reversedTrip(w, orderId, bales[0].reference, true);
      await archivePhysicalTrip(w, archivedId);
      const { dispatchId: activeId } = await postedTrip(w, orderId, [bales[0].reference]);

      const { reconciliation, overview } = await summaries(w, orderId);
      expect.soft(reconciliation.ready).toBe(true);
      expect.soft(reconciliation.blockingReasons).toEqual([]);
      expect.soft(reconciliation.summary).toMatchObject({ tripCount: 1, postedTrips: 1, customerTotal: "100.00" });
      expect.soft(reconciliation.trips.map((t: { dispatchId: string }) => t.dispatchId)).toEqual([String(activeId)]);
      expect.soft(overview.notices).toEqual([]);
      expect.soft(overview.summary).toMatchObject({
        tripCount: 1,
        tripCustomerTotal: "100.00",
        internalExpenses: "0.00",
      });
      expect.soft(overview.charges).toEqual([]);

      const history = await w.agent.get(`${dispatchBase(orderId)}/${archivedId}/financial-history`);
      expect(history.status, history.text).toBe(200);
      expect(history.body.financial.status).toBe("REVERSED");
      expect(history.body.postings.map((p: { kind: string }) => p.kind)).toEqual(["REVERSAL", "POST"]);
      expect(history.body.postings.every((p: { voucherIds: unknown[] }) => p.voucherIds.length === 2)).toBe(true);
      const charges = await w.q(
        `SELECT name, amount::text, locked_at IS NOT NULL AS locked, posted_voucher_id
           FROM factory_dispatch_trip_charges WHERE dispatch_id = $1`,
        [archivedId]
      );
      expect(charges).toEqual([
        expect.objectContaining({ name: "Cancelled truck haulage", amount: "12.50", locked: true }),
      ]);
      expect(charges[0].posted_voucher_id).not.toBeNull();

      const approved = await w.agent.post(`${dispatchBase(orderId)}/order-reconciliation/approve`).send({
        confirm: true,
        expectedFingerprint: reconciliation.fingerprint,
        reason: "Supervisor reviewed the replacement truck and retained reversal",
      });
      expect(approved.status, approved.text).toBe(200);
      const finalized = await w.agent.post(`${dispatchBase(orderId)}/combined-invoice/finalize`).send({
        confirm: true,
        confirmNoDuplicateReceivable: true,
        confirmTripChargesReviewed: true,
        expectedFingerprint: reconciliation.fingerprint,
        reason: "Finalize the replacement truck without the cancelled reversed trip",
      });
      expect(finalized.status, finalized.text).toBe(200);
      expect(finalized.body).toMatchObject({ goodsSubtotal: "100.00", tripCount: 1, replayed: false });
      const audit = await w.agent.get(`${dispatchBase(orderId)}/release-readiness`);
      expect(audit.status, audit.text).toBe(200);
      expect.soft(audit.body.integrity).toMatchObject({
        finalized: true,
        signedReconciliation: true,
        passed: true,
        expectedInvoiceTotal: "100.00",
        originalTruckReceivable: "100.00",
      });
      expect
        .soft(audit.body.integrity.checks)
        .toContainEqual(expect.objectContaining({ code: "FINAL_INVOICE_TRIP_STATES", state: "PASS" }));
      expect(
        await w.q(
          `SELECT dispatch_id::text, status FROM factory_dispatch_trip_financials WHERE order_id = $1 ORDER BY dispatch_id`,
          [orderId]
        )
      ).toEqual([
        { dispatch_id: String(archivedId), status: "REVERSED" },
        { dispatch_id: String(activeId), status: "CONSOLIDATED" },
      ]);
    });
  });

  it.each(["DRAFT", "POSTED", "CONSOLIDATED"])(
    "still reports an archived trip with %s financial records as inconsistent",
    async (status) => {
      await withFactoryWorld(async (w) => {
        const { orderId, bales } = await loadingWithBales(w, ["100.00"]);
        const archivedId = await reversedTrip(w, orderId, bales[0].reference);
        await archivePhysicalTrip(w, archivedId);
        await postedTrip(w, orderId, [bales[0].reference]);
        // Model inconsistent legacy data without bypassing the physical
        // evidence triggers: change financial status after the archive.
        await w.q(`UPDATE factory_dispatch_trip_financials SET status = $2 WHERE dispatch_id = $1`, [
          archivedId,
          status,
        ]);

        const { reconciliation, overview } = await summaries(w, orderId);
        expect(reconciliation.ready).toBe(false);
        expect(reconciliation.blockingReasons).toContain("Unexpected or repeated financial trip record");
        expect(overview.notices).toContain("A financial trip exists without a matching physical dispatch record.");
      });
    }
  );

  it("keeps a reversed trip visible until its physical dispatch is archived", async () => {
    await withFactoryWorld(async (w) => {
      const { orderId, bales } = await loadingWithBales(w, ["100.00"]);
      const dispatchId = await reversedTrip(w, orderId, bales[0].reference);

      const { reconciliation, overview } = await summaries(w, orderId);
      expect(reconciliation.ready).toBe(false);
      expect(reconciliation.trips).toEqual([
        expect.objectContaining({ dispatchId: String(dispatchId), financialStatus: "REVERSED" }),
      ]);
      expect(overview.trips).toEqual([
        expect.objectContaining({ id: String(dispatchId), status: "OPEN", financialStatus: "REVERSED" }),
      ]);
    });
  });
});
