/** Moving the start of a lease: which posted months it takes back, and what it refuses. */
import { describe, expect, it } from "vitest";
import { db } from "../server/db";
import { reconcileRentalStart } from "../server/services/rental/reconcileRentalStart";
import { rowInserter } from "./helpers/insertRow";
import { withReportWorld, type ReportWorld } from "./helpers/reportCaseWorld";

async function lease(w: ReportWorld) {
  const insert = rowInserter(w.one);
  const rent = await w.ledger("Rent", "Expense");
  const payable = await w.ledger("Rent payable", "Liability");
  const unit = await insert("property_units", {
    company_id: w.companyId,
    module: "ERP",
    unit_number: "S1",
    unit_type: "SHOP",
    location_group: "Town",
  });
  const contract = await insert("property_contracts", {
    company_id: w.companyId,
    module: "ERP",
    unit_id: unit,
    tenant_name: "Shop",
    start_date: "2026-01-15",
    rental_amount: 100,
    currency: "USD",
    billing_policy: "ANNIVERSARY",
    status: "ACTIVE",
  });
  const accrual = async (day: string, description = "Rent accrual - S1") => {
    const voucher = await w.voucher("Journal", day, { total: 100, description });
    await w.entry(voucher, rent, 100, 0);
    await w.entry(voucher, payable, 0, 100);
    return voucher;
  };
  const month = (number: number, over: Record<string, unknown> = {}) =>
    insert("property_monthly_ledger", {
      company_id: w.companyId,
      module: "ERP",
      unit_id: unit,
      contract_id: contract,
      year: 2026,
      month: number,
      expected_amount: 100,
      paid_amount: 0,
      ...over,
    });
  const move = (start: string) =>
    db.transaction((tx) =>
      reconcileRentalStart(tx, w.companyId, contract, start, { userId: w.userId, username: "admin" })
    );
  const months = async () =>
    (
      await w.q<{ month: number }>("SELECT month FROM property_monthly_ledger WHERE contract_id=$1 ORDER BY month", [
        contract,
      ])
    ).map((row) => Number(row.month));
  const live = async (voucher: number) =>
    (await w.q("SELECT id FROM vouchers WHERE id=$1 AND deleted_at IS NULL", [voucher])).length === 1;
  return { accrual, month, move, months, live };
}

describe("moving the start of a lease", () => {
  it("takes back the unpaid accruals before the new start and keeps later months", () =>
    withReportWorld(async (w) => {
      const { accrual, month, move, months, live } = await lease(w);
      const january = await accrual("2026-01-15");
      const march = await accrual("2026-03-15");
      await month(1, { accrual_voucher_id: january });
      await month(2);
      await month(3, { accrual_voucher_id: march });
      await move("2026-01-15");
      expect(await months()).toEqual([1, 2, 3]);
      await move("2026-03-15");
      expect(await months()).toEqual([3]);
      expect([await live(january), await live(march)]).toEqual([false, true]);
    }));

  it("refuses when an earlier month was paid or noted, or its accrual is not an ordinary one", () =>
    withReportWorld(async (w) => {
      const { accrual, month, move, months } = await lease(w);
      const id = await month(1, { paid_amount: 40 });
      await expect(move("2026-02-15")).rejects.toThrow("Review the earlier month's payment");
      await w.q("UPDATE property_monthly_ledger SET paid_amount=0, notes='Agreed' WHERE id=$1", [id]);
      await expect(move("2026-02-15")).rejects.toThrow("Review the earlier month's payment");
      const other = await accrual("2026-01-15", "Something else");
      await w.q("UPDATE property_monthly_ledger SET notes=NULL, accrual_voucher_id=$2 WHERE id=$1", [id, other]);
      await expect(move("2026-02-15")).rejects.toThrow("This accrual is shared or changed");
      await expect(move("2026-02-20")).rejects.toThrow("Changing the billing day");
      expect(await months()).toEqual([1]);
    }));
});
