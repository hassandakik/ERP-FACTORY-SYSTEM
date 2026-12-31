/** Moving a lease's start later drops only the earlier months, and only when nothing was paid or noted on them. */
import { describe, expect, it } from "vitest";
import { db } from "../server/db";
import { reconcileRentalStart } from "../server/services/rental/reconcileRentalStart";
import { rowInserter } from "./helpers/insertRow";
import { ledgerOf, voucherOf, type Row } from "./helpers/money99aVoucher";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

/** A lease from 1 January 2026 with accrued January to March rent. */
async function lease(w: FactoryWorld, january: Row = {}) {
  const insert = rowInserter(w.one);
  const expense = await ledgerOf(w, "RENT", "Indirect Expense");
  const payable = await ledgerOf(w, "RENT-DUE", "Liability");
  const company_id = w.companyId;
  const unit_id = await insert("property_units", {
    company_id,
    unit_number: "1",
    unit_type: "SHOP",
    location_group: "A",
  });
  const contract_id = await insert("property_contracts", {
    company_id,
    unit_id,
    tenant_name: "Tenant",
    start_date: "2026-01-01",
  });
  const vouchers: number[] = [];
  for (const month of [1, 2, 3]) {
    const accrual_voucher_id = await voucherOf(
      w,
      [
        [expense, "100.00", "0"],
        [payable, "0", "100.00"],
      ],
      { description: `Rent accrual - ${month}/2026` }
    );
    vouchers.push(accrual_voucher_id);
    const values = { company_id, contract_id, unit_id, year: 2026, month, expected_amount: "100", accrual_voucher_id };
    await insert("property_monthly_ledger", { ...values, ...(month === 1 ? january : {}) });
  }
  const move = (start: string) =>
    db.transaction((tx) =>
      reconcileRentalStart(tx, w.companyId, contract_id, start, { userId: w.userId, username: w.username })
    );
  const months = async () =>
    (
      await w.q<{ month: number }>("SELECT month FROM property_monthly_ledger WHERE contract_id = $1 ORDER BY month", [
        contract_id,
      ])
    ).map((row) => row.month);
  const live = async () =>
    (
      await w.q<{ id: number }>("SELECT id FROM vouchers WHERE id = ANY($1) AND deleted_at IS NULL ORDER BY id", [
        vouchers,
      ])
    ).map((row) => row.id);
  return { insert, contract_id, unit_id, vouchers, move, months, live };
}

describe("moving a lease's start date", () => {
  it("retires the accruals of the earlier months and keeps the rest", () =>
    withFactoryWorld(async (w) => {
      const l = await lease(w);
      await l.move("2026-03-01");
      expect(await l.months()).toEqual([3]);
      expect(await l.live()).toEqual([l.vouchers[2]]);
    }));

  it("drops an earlier month that was never accrued", () =>
    withFactoryWorld(async (w) => {
      const l = await lease(w, { accrual_voucher_id: null });
      await l.move("2026-02-01");
      expect(await l.months()).toEqual([2, 3]);
      expect(await l.live()).toEqual(l.vouchers);
    }));

  it("refuses when an earlier month is paid, noted or its accrual was changed, and keeps everything", () =>
    withFactoryWorld(async (w) => {
      const l = await lease(w);
      const refused = async (message: string, start = "2026-02-01") => {
        await expect(l.move(start)).rejects.toMatchObject({ status: 409, message: expect.stringContaining(message) });
        expect(await l.months()).toEqual([1, 2, 3]);
        expect(await l.live()).toEqual(l.vouchers);
      };
      const january = (paid: string, notes: string | null, expected: string) =>
        w.q(
          `UPDATE property_monthly_ledger SET paid_amount = $2, notes = $3, expected_amount = $4
            WHERE contract_id = $1 AND month = 1`,
          [l.contract_id, paid, notes, expected]
        );
      await refused("billing day", "2026-02-15");
      await january("40", null, "100");
      await refused("earlier month's payment");
      await january("0", "agreed", "100");
      await refused("earlier month's payment");
      await january("0", null, "90");
      await refused("shared or changed");
      await january("0", null, "100");
      await l.insert("property_payments", {
        company_id: w.companyId,
        contract_id: l.contract_id,
        unit_id: l.unit_id,
        amount: "100",
        payment_date: "2026-01-05",
        for_year: 2026,
        for_month: 1,
      });
      await refused("Move or reverse payments");
    }));
});
