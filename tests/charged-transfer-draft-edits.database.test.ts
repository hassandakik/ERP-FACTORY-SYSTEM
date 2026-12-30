/**
 * Editing an optional stock transfer whose charges are still a draft, over
 * the real routes: the lines change, the charges stay a draft, no stock moves
 * and nothing is posted. A stale screen or a waiting revision refuses the save.
 */
import { describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { revisionWorld, transferQuantities, type RevisionWorld } from "./helpers/stockTransferRevisionWorld";

const CHARGE = {
  description: "Freight",
  debitAccountId: 1,
  creditAccountId: 2,
  amount: "7",
  currency: "USD",
  fxRateToUsd: "1",
  amountUsd: "7.00",
};

const chargedDraft = (work: (w: FactoryWorld, r: RevisionWorld) => Promise<void>) =>
  withFactoryWorld(async (w) => {
    const r = await revisionWorld(w);
    await w.q("UPDATE vouchers SET optional=true WHERE id=$1", [r.voucherId]);
    await w.q("UPDATE stock_transfer_vouchers SET inventory_applied=false, charge_lifecycle=$2::jsonb WHERE id=$1", [
      r.transferId,
      JSON.stringify({ status: "draft", revision: 1, charges: [CHARGE], lastJournalId: null }),
    ]);
    await work(w, r);
  });

const effects = async (w: FactoryWorld) => ({
  stock: await w.q(
    "SELECT location_id, stock_item_id, quantity, total_value FROM inventory WHERE company_id=$1 ORDER BY id",
    [w.companyId]
  ),
  vouchers: await w.q("SELECT id, voucher_type, optional FROM vouchers WHERE company_id=$1 ORDER BY id", [w.companyId]),
});
const draftState = async (w: FactoryWorld, r: RevisionWorld) =>
  (await w.q("SELECT charge_lifecycle AS state FROM stock_transfer_vouchers WHERE id=$1", [r.transferId]))[0].state;

async function revisionBody(w: FactoryWorld, r: RevisionWorld, extra: object = {}) {
  const [voucher] = await w.q("SELECT voucher_date::text AS date FROM vouchers WHERE id=$1", [r.voucherId]);
  return {
    voucherId: r.voucherId,
    chargeRevision: 1,
    destinationLocationId: r.shop,
    voucherDate: String(voucher.date).slice(0, 10),
    note: "Recount",
    items: [
      {
        stockItemId: r.itemA,
        stockItemName: "Bale A",
        sourceLocationId: w.locationId,
        originalQuantity: 4,
        newQuantity: 6,
      },
    ],
    ...extra,
  };
}

describe("an optional transfer with draft charges", () => {
  it("applies a quantity revision, with its record and audit entries, and posts nothing", () =>
    chargedDraft(async (w, r) => {
      const before = await effects(w);
      const url = `/api/stock-transfers/${r.transferId}/draft-revisions`;
      const saved = await w.agent.post(url).send(await revisionBody(w, r));
      expect(saved.status, saved.text).toBe(201);
      expect(saved.body).toMatchObject({ success: true, transition: "approved" });
      expect(await transferQuantities(w, r.transferId)).toEqual([6, 2]);
      expect(await draftState(w, r)).toMatchObject({ status: "draft", revision: 2, charges: [{ amountUsd: "7.00" }] });
      expect(await effects(w)).toEqual(before);
      const audit = await w.q(
        "SELECT action, changes FROM audit_log WHERE company_id=$1 AND table_name='stock_transfer_revisions' ORDER BY id",
        [w.companyId]
      );
      expect(audit.map((entry) => entry.action)).toEqual(["create", "approve"]);
      expect(audit[0].changes).toMatchObject({
        status: { new: "pending" },
        note: { new: "Recount" },
        itemCount: { new: 1 },
      });
      expect(audit[1].changes).toMatchObject({
        status: { old: "pending", new: "approved" },
        changedItemCount: { new: 1 },
      });

      const stale = await w.agent.post(url).send(await revisionBody(w, r));
      expect([stale.status, stale.body.code]).toEqual([409, "STOCK_TRANSFER_REVISION_STALE"]);
    }));

  it("refuses a revision while someone else's is waiting for review", () =>
    chargedDraft(async (w, r) => {
      await w.q(
        "INSERT INTO stock_transfer_revisions(transfer_id,revision_number,status,created_by) VALUES($1,9,'pending',$2)",
        [r.transferId, w.userId]
      );
      const refused = await w.agent
        .post(`/api/stock-transfers/${r.transferId}/draft-revisions`)
        .send(await revisionBody(w, r));
      expect([refused.status, refused.body.code]).toEqual([409, "STOCK_TRANSFER_REVISION_STATUS"]);
      expect(await transferQuantities(w, r.transferId)).toEqual([4, 2]);
    }));

  it("saves the lines from the voucher editor and refuses an edit without a version", () =>
    chargedDraft(async (w, r) => {
      const before = await effects(w);
      const url = `/api/stock-transfers/${r.transferId}`;
      const body = {
        destinationLocationId: r.shop,
        notes: "Edited",
        items: [{ stockItemId: r.itemA, sourceLocationId: w.locationId, quantity: 3, rate: 2 }],
      };
      const unversioned = await w.agent.put(url).send(body);
      expect([unversioned.status, unversioned.body.message]).toEqual([
        409,
        "Use a versioned online edit for a charged transfer.",
      ]);
      const read = await w.agent.get(`/api/vouchers/${r.voucherId}`);
      expect(read.body.editVersion, read.text).toBeTruthy();
      const saved = await w.agent.put(url).send({ ...body, expectedVersion: read.body.editVersion });
      expect(saved.status, saved.text).toBe(200);
      expect(saved.body.transfer).toMatchObject({ id: r.transferId, inventoryApplied: false });
      expect(await transferQuantities(w, r.transferId)).toEqual([3]);
      expect(await draftState(w, r)).toMatchObject({ status: "draft", revision: 2, charges: [{ amountUsd: "7.00" }] });
      expect(await effects(w)).toEqual(before);
    }));
});

describe("the voucher step the transfer editor sends before the lines", () => {
  const header = async (w: FactoryWorld, r: RevisionWorld) =>
    (
      await w.q("SELECT voucher_date::text AS date, description, optional, total_amount FROM vouchers WHERE id=$1", [
        r.voucherId,
      ])
    )[0];
  const editorStep = (date: unknown) => ({
    voucherDate: String(date).slice(0, 10),
    description: "Typed in the editor",
    totalAmount: "99.00",
    optional: true,
  });

  it("only checks the version of a charged draft, and leaves the voucher as it is", () =>
    chargedDraft(async (w, r) => {
      const before = await header(w, r);
      const checked = await w.agent.patch(`/api/vouchers/${r.voucherId}`).send(editorStep(before.date));
      expect(checked.status, checked.text).toBe(200);
      expect(checked.body.editVersion).toBeTruthy();
      expect(await header(w, r)).toEqual(before);
    }));

  it("refuses to re-date a charged draft", () =>
    chargedDraft(async (w, r) => {
      const before = await header(w, r);
      const nextDay = new Date(`${String(before.date).slice(0, 10)}T00:00:00Z`);
      nextDay.setUTCDate(nextDay.getUTCDate() + 1);
      const refused = await w.agent
        .patch(`/api/vouchers/${r.voucherId}`)
        .send(editorStep(nextDay.toISOString().slice(0, 10)));
      expect([refused.status, refused.body.message]).toEqual([
        409,
        "Keep the original date when editing a charged draft.",
      ]);
      expect(await header(w, r)).toEqual(before);
    }));

  it("saves the header of an optional transfer that has no charges", () =>
    chargedDraft(async (w, r) => {
      await w.q("UPDATE stock_transfer_vouchers SET charge_lifecycle=NULL WHERE id=$1", [r.transferId]);
      const before = await header(w, r);
      const saved = await w.agent.patch(`/api/vouchers/${r.voucherId}`).send(editorStep(before.date));
      expect(saved.status, saved.text).toBe(200);
      expect(await header(w, r)).toMatchObject({ description: "Typed in the editor", optional: true });
    }));
});
