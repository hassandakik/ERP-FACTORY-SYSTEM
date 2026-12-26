/** Money that follows a container or a transfer: receiving charges and a transfer's charge journals. */
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { containers } from "@shared/schema";
import { db } from "../server/db";
import { postChargeVouchers } from "../server/services/containers/offload-lifecycle/charge-vouchers";
import type { ContainerOffloadLifecycleInput } from "../server/services/containers/offload-lifecycle/types";
import { verifiedLocalOffloadChargeVoucherIdsTx } from "../server/services/containers/offload-lifecycle/verifiedLocalOffloadChargeVoucherIdsTx";
import { suspendChargeJournals } from "../server/services/inventory/stock-transfer-charges/suspendChargeJournals";
import { closeBooks } from "./helpers/dispatchFlowFixture";
import { rowInserter } from "./helpers/insertRow";
import { asStoredEvidence, ledgerOf, postedAs, voucherOf, type Row } from "./helpers/money99aVoucher";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

async function containerOf(w: FactoryWorld, number: string, over: Row = {}) {
  const insert = rowInserter(w.one);
  const supplier = await insert("suppliers", {
    company_id: w.companyId,
    legal_name: `${w.tag} supplier`,
    email: `${w.tag}@x.test`,
    code: `${w.tag}SU`,
  });
  return insert("containers", {
    company_id: w.companyId,
    supplier_id: supplier,
    container_number: number,
    import_date: "2026-06-10",
    ...over,
  });
}

describe("charges posted when a container is received", () => {
  async function charged(w: FactoryWorld, input: Partial<ContainerOffloadLifecycleInput>) {
    const id = await containerOf(w, `${w.tag}CN`);
    const post = (over: Partial<ContainerOffloadLifecycleInput>) =>
      db.transaction(async (tx) => {
        const [container] = await tx.select().from(containers).where(eq(containers.id, id));
        await postChargeVouchers(tx, container, w.companyId, {
          containerId: id,
          mode: "create-or-replace",
          companyId: w.companyId,
          locationId: w.locationId,
          offloadDate: "2026-06-20",
          duties: "0",
          officeCharges: "0",
          transferCharges: "0",
          transportFees: "0",
          ...input,
          ...over,
        });
      });
    const posted = (prefix: string) =>
      w.q(
        `SELECT la.code, ve.debit_amount::float8 AS debit, ve.credit_amount::float8 AS credit
           FROM vouchers v JOIN voucher_entries ve ON ve.voucher_id = v.id
           JOIN ledger_accounts la ON la.id = ve.ledger_account_id
          WHERE v.company_id = $1 AND v.voucher_number LIKE $2 ORDER BY ve.debit_amount DESC`,
        [w.companyId, `${prefix}-%`]
      );
    return { post, posted };
  }

  it("moves office charges only between asset accounts", async () => {
    await withFactoryWorld(async (w) => {
      const office = await ledgerOf(w, "OFFICE", "Asset");
      const cash = await ledgerOf(w, "TILL", "Cash");
      const rent = await ledgerOf(w, "RENT", "Expense");
      const { post, posted } = await charged(w, {
        officeCharges: "25.50",
        officeChargesAccountId: office,
        officeChargesCashAccountId: cash,
      });
      await expect(post({ officeChargesAccountId: rent })).rejects.toMatchObject({
        status: 400,
        message: 'Office charges account "RENT" must be an Asset-type account.',
      });
      expect(await posted("OFFICE")).toEqual([]);
      await post({});
      expect(await posted("OFFICE")).toEqual([
        { code: "OFFICE", debit: 25.5, credit: 0 },
        { code: "TILL", debit: 0, credit: 25.5 },
      ]);
    });
  });

  it("owes transport to the transport payable when no usable account was chosen", async () => {
    await withFactoryWorld(async (w) => {
      const expense = await ledgerOf(w, "FUEL", "Expense");
      const { post, posted } = await charged(w, { transportFees: "40" });
      await post({ transportAccountId: expense });
      const owed = [
        { code: "TRANSPORT", debit: 40, credit: 0 },
        { code: "TRANSPORT_PAYABLE", debit: 0, credit: 40 },
      ];
      expect(await posted("TRANS")).toEqual(owed);
    });
    await withFactoryWorld(async (w) => {
      const { post, posted } = await charged(w, { transportFees: "12" });
      await post({});
      expect(await posted("TRANS")).toEqual([
        { code: "TRANSPORT", debit: 12, credit: 0 },
        { code: "TRANSPORT_PAYABLE", debit: 0, credit: 12 },
      ]);
    });
  });

  it("never credits an additional charge to a missing or an expense account", async () => {
    await withFactoryWorld(async (w) => {
      const direct = await ledgerOf(w, "PORT", "Direct Expense");
      const { post, posted } = await charged(w, {});
      const charge = (ledgerAccountId: number) =>
        post({ additionalCharges: [{ description: "Scanner", amount: 9, ledgerAccountId }] });
      await expect(charge(2147483000)).rejects.toMatchObject({
        code: "CONTAINER_OFFLOAD_ADDITIONAL_ACCOUNT_INVALID",
        status: 400,
      });
      await expect(charge(direct)).rejects.toThrow(
        'Additional charge "Scanner" cannot credit the "PORT" expense account.'
      );
      expect(await posted("CHG")).toEqual([]);
    });
  });
});

it("knows a verified container's own charge vouchers by their posting record and stops when one has none", async () => {
  await withFactoryWorld(async (w) => {
    const number = "FD-1-2-3";
    const id = await containerOf(w, `${w.tag}CN`);
    const expense = await ledgerOf(w, "DUTIES", "Expense");
    const cash = await ledgerOf(w, "TILL", "Cash");
    const voucher = (voucherNumber: string) =>
      voucherOf(
        w,
        [
          [expense, "10", "0"],
          [cash, "0", "10"],
        ],
        { voucher_number: voucherNumber }
      );
    const own = (containerNumber = number) =>
      db.transaction((tx) => verifiedLocalOffloadChargeVoucherIdsTx(tx, w.companyId, id, containerNumber));
    const duty = await voucher(`DUTY-${number}-${id}`);
    await expect(own()).rejects.toMatchObject({
      status: 409,
      message: "Local offload charge is missing its durable posting identity",
    });
    await postedAs(w, duty, "container-offload-charge", `${w.companyId}:${id}:duties`);
    const extra = await voucher(`CHG-${number}-${id}-0`);
    await postedAs(w, extra, "container-offload-charge", `${w.companyId}:${id}:0:additional`);
    const someoneElses = await voucher(`DUTY-${number}-${id + 1}`);
    expect(await own()).toEqual([duty, extra]);
    expect(await own()).not.toContain(someoneElses);
    await expect(own("HASU5142160")).rejects.toMatchObject({ status: 409, code: "PROPERTIES_RECEIPT_HELD" });
  });
});

describe("taking a transfer's charge journals off the books", () => {
  async function chargedTransfer(w: FactoryWorld) {
    const insert = rowInserter(w.one);
    const stock = await ledgerOf(w, "STOCKX", "Asset");
    const owed = await ledgerOf(w, "FREIGHT", "Liability");
    const lines: [number, string, string][] = [
      [stock, "15", "0"],
      [owed, "0", "15"],
    ];
    const transferVoucher = await voucherOf(w, lines, { voucher_type: "Stock Transfer" });
    const journal = await asStoredEvidence(w, () =>
      voucherOf(w, lines, {
        voucher_number: `${w.tag}JV`,
        source_module: "STOCK_TRANSFER_ORDER_CHARGES",
      })
    );
    const transfer = await asStoredEvidence(w, async () => {
      const id = await insert("stock_transfer_vouchers", {
        voucher_id: transferVoucher,
        destination_location_id: w.locationId,
        inventory_applied: true,
        workflow_origin: "stock_transfer_order",
        charge_voucher_id: journal,
        charge_posting: "{}",
        charge_lifecycle: JSON.stringify({ status: "posted", revision: 1 }),
      });
      await insert("inventory_value_movements", {
        company_id: w.companyId,
        location_id: w.locationId,
        movement_date: "2026-06-15",
        quantity_delta: "0",
        value_delta: "15",
        source_id: `${id}:1`,
        source_number: `${w.tag}JV`,
        source_type: "stock-transfer-order-charges",
      });
      return id;
    });
    await postedAs(w, journal, "stock-transfer-order-charges", `${transfer}:1`);
    const values = () =>
      w.q("SELECT source_number, value_delta::float8 AS value FROM inventory_value_movements WHERE company_id = $1", [
        w.companyId,
      ]);
    const suspend = (original = journal, moveTo?: string) =>
      db.transaction((tx) => suspendChargeJournals(tx, w.companyId, transfer, original, moveTo));
    return { journal, values, suspend };
  }

  it("removes the journal and its stock value together", async () => {
    await withFactoryWorld(async (w) => {
      const { journal, values, suspend } = await chargedTransfer(w);
      await expect(suspend(journal + 100000)).rejects.toThrow("The linked charge journal was not found.");
      expect(await suspend()).toEqual([journal]);
      expect(await values()).toEqual([]);
      const [voucher] = await w.q("SELECT optional, deleted_at IS NOT NULL AS deleted FROM vouchers WHERE id = $1", [
        journal,
      ]);
      expect(voucher).toEqual({ optional: true, deleted: true });
    });
  });

  it("moves the stock value to the transfer's own number when the charges move into it", async () => {
    await withFactoryWorld(async (w) => {
      const { journal, values, suspend } = await chargedTransfer(w);
      expect(await suspend(journal, "ST-9")).toEqual([journal]);
      expect(await values()).toEqual([{ source_number: "ST-9", value: 15 }]);
    });
  });

  it("changes nothing in a closed period", async () => {
    await withFactoryWorld(async (w) => {
      const { values, suspend } = await chargedTransfer(w);
      const before = await values();
      await closeBooks(w, "2026-06-30");
      await expect(suspend()).rejects.toThrow();
      expect(await values()).toEqual(before);
    });
  });
});
