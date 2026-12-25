/** Bought sacks: stock leaves or returns only with the accounts, dates and pieces it was received with. */
import { expect, it } from "vitest";

import { db, type DbTransaction } from "../server/db";
import { offloadSubmittedSacks } from "../server/services/retail/offloadSubmittedSack";
import { previewSackOffload } from "../server/services/retail/readSackOffload";
import {
  listSackInventoryOptions,
  readSackLocationInventory,
} from "../server/services/retail/readSackLocationInventory";
import { assertCashLeg, postCashLeg } from "../server/services/retail/retail-sack-custody/factorySackPaymentJournals";
import { removeSubmittedSackStockTx } from "../server/services/retail/reverse-external-pending-sack/removeSubmittedSackStockTx";
import { rowInserter } from "./helpers/insertRow";
import { asStoredEvidence, ledgerOf, voucherOf } from "./helpers/money99aVoucher";
import { retailSackPosFixture } from "./helpers/retailSackPosFixture";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const inTx = <T>(work: (tx: DbTransaction) => Promise<T>) => db.transaction(work);

async function shop(w: FactoryWorld) {
  const f = await retailSackPosFixture(w);
  const stored = async (id: number) =>
    (await w.q<{ metadata: object }>("SELECT metadata FROM retail_stock_operations WHERE id = $1", [id]))[0].metadata;
  const variant = async (id: number) => {
    const { batches } = (await stored(id)) as { batches: { variantId: number }[] };
    return batches[0].variantId;
  };
  const mapped = async (accountId: number) =>
    w.q(
      "UPDATE retail_accounting_settings SET inventory_asset_ledger_account_id = $3 WHERE company_id = $1 AND location_id = $2",
      [w.companyId, f.mainId, accountId]
    );
  const takeBack = async (id: number, today = "2999-01-01") => {
    const raw = await stored(id);
    return inTx((tx) =>
      removeSubmittedSackStockTx(tx, w.companyId, id, raw, { today, actor: f.actor, reason: "Returned" })
    );
  };
  const onHand = () =>
    w.q(
      "SELECT location_id, sum(quantity)::float8 AS quantity FROM retail_variant_inventory WHERE company_id = $1 GROUP BY 1 ORDER BY 1",
      [w.companyId]
    );
  return { ...f, stored, variant, mapped, takeBack, onHand };
}
const retail = <T>(work: (w: FactoryWorld) => Promise<T>) => withFactoryWorld(work);

it("sacks are listed per supplier of the active company, and previewed in the order received", async () => {
  await retail(async (w) => {
    const f = await shop(w);
    const first = await f.make("A", "10.00", 2);
    const second = await f.make("B", "20.00", 4);
    const supplierId = await w.one("SELECT id FROM suppliers WHERE company_id = $1", [w.companyId]);
    const listed = await readSackLocationInventory(w.companyId, { supplierId: String(supplierId), status: "all" });
    expect(JSON.stringify(listed)).toContain(`${w.tag}-B-B`);
    await expect(readSackLocationInventory(w.companyId, { supplierId: "2147483000", status: "all" })).rejects.toThrow(
      "Supplier does not belong to this company"
    );
    await expect(listSackInventoryOptions(w.companyId, { companyId: String(w.companyId + 1) })).rejects.toThrow(
      "Active company changed; reopen Location Inventory"
    );
    const preview = await previewSackOffload(w.companyId, {
      companyId: String(w.companyId),
      sackIds: `${second.id},${first.id}`,
    });
    expect(preview.sacks.map((sack) => sack.sackReference)).toEqual([`${w.tag}-B-A`, `${w.tag}-B-B`]);
  });
});

it("a sack goes back to its supplier only as whole, physical pieces, after it was submitted", async () => {
  await retail(async (w) => {
    const f = await shop(w);
    const sack = await f.make("A", "10.00", 2);
    await expect(f.takeBack(sack.id, "2000-01-01")).rejects.toThrow("Reversal cannot precede submission or offload");
    await f.offload([sack]);
    const sold = await f.sell("sale", await f.variant(sack.id), 1);
    expect(sold.status, sold.text).toBe(201);
    const { sale } = sold.body as { sale: { id: number; items: { id: number }[] } };
    const refund = await f.refund(sale.id, sale.items[0].id, 1, false, "written-off-refund");
    expect(refund.status, refund.text).toBe(201);
    const held = await f.onHand();
    await expect(f.takeBack(sack.id)).rejects.toThrow("Written-off pieces cannot be returned to the supplier");
    expect(await f.onHand()).toEqual(held);
  });
});

it("a sack is offloaded and sold only on the stock account it was booked to", async () => {
  await retail(async (w) => {
    const f = await shop(w);
    const sack = await f.make("A", "10.00", 4);
    const other = await f.make("B", "10.00", 1);
    await f.offload([other]);
    const [{ id: usual }] = await w.q<{ id: number }>(
      "SELECT inventory_asset_ledger_account_id AS id FROM retail_accounting_settings WHERE company_id = $1 AND location_id = $2",
      [w.companyId, f.mainId]
    );
    const pending = await w.one(
      "SELECT id FROM ledger_accounts WHERE company_id = $1 AND code = 'RETAIL-PENDING-SACK'",
      [w.companyId]
    );
    const another = await ledgerOf(w, "OTHERSTOCK", "Asset");
    const variantId = await f.variant(sack.id);
    const part = async (quantity: number) => {
      const { version } = (await f.stored(sack.id)) as { version: number };
      return offloadSubmittedSacks(
        w.companyId,
        {
          ...{ companyId: w.companyId, idempotencyKey: `${w.tag}-part-${quantity}-of-sack`, toLocationId: f.mainId },
          sacks: [{ sackId: sack.id, expectedVersion: version, mode: "partial", lines: [{ variantId, quantity }] }],
        },
        f.actor
      );
    };
    await f.mapped(pending);
    await expect(part(1)).rejects.toThrow("Destination inventory must be an active non-pending asset");
    await f.mapped(usual);
    await part(2);
    const held = await f.onHand();
    await f.mapped(another);
    await expect(part(1)).rejects.toThrow("Offload account mapping changed; reconcile prior transfers first");
    const refused = await f.sell("moved-account", variantId, 1);
    expect(refused.status).toBeGreaterThanOrEqual(400);
    expect(refused.text).toContain("Sack location or inventory account changed");
    expect(await f.onHand()).toEqual(held);
    await f.mapped(usual);
    expect((await f.sell("usual-account", variantId, 1)).status).toBe(201);
  });
});

it("a paired cash transfer is accepted only as it was posted", async () => {
  await retail(async (w) => {
    const insert = rowInserter(w.one);
    const supplier = await insert("suppliers", { company_id: w.companyId, code: "S", legal_name: "S", email: "" });
    const cash = await ledgerOf(w, "CASHBOX", "Cash");
    const leg = {
      ...{ companyId: w.companyId, side: "retail" as const, partyId: supplier, ledgerId: null, amount: "25.00" },
      ...{ cash: { type: "cash" as const, id: cash }, paymentId: 900001 },
    };
    const voucherId = await inTx((tx) => postCashLeg(tx, leg, "2026-06-10", "T1", w.userId));
    const check = (id: number) =>
      inTx((tx) =>
        assertCashLeg(tx, leg, { voucherId: id, date: "2026-06-10", reversalOf: null, expectedReversal: null })
      );
    expect((await check(voucherId)).entries).toHaveLength(2);
    await expect(check(await voucherOf(w, []))).rejects.toThrow(
      "Original paired cash journal or reversal is inconsistent"
    );
    await asStoredEvidence(w, () =>
      w.q("UPDATE voucher_entries SET ledger_account_id = $2 WHERE voucher_id = $1 AND ledger_account_id = $3", [
        voucherId,
        cash + 1,
        cash,
      ])
    );
    await expect(check(voucherId)).rejects.toThrow("Paired settlement voucher lines disagree with the actual transfer");
  });
});
