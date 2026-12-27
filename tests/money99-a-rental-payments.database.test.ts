/** Rent payments: a stale or altered plan never posts cash, and deleting a payment takes its follow-up vouchers along. */
import { describe, expect, it } from "vitest";

import { db } from "../server/db";
import { findOrCreateLedgerAccount } from "../server/services/rental/shared/rentalLedgerAccounts";
import { allocateRentalPaymentGroup } from "../server/services/rental/allocateRentalPaymentGroup";
import { postScheduledGroup } from "../server/services/rental/rentalPaymentPostingServicePostScheduledGroup";
import { rowInserter } from "./helpers/insertRow";
import { ledgerOf, voucherOf, type Row } from "./helpers/money99aVoucher";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

async function rented(w: FactoryWorld, module: "ERP" | "PROPERTIES" = "ERP") {
  const insert = rowInserter(w.one);
  const own = { company_id: w.companyId, module };
  const cash = await ledgerOf(w, `${w.tag}CASH`, "Cash");
  const unit = await insert("property_units", {
    ...own,
    unit_number: `${w.tag}U`,
    unit_type: "WAREHOUSE",
    location_group: "Main",
  });
  const lease = (over: Row = {}) =>
    insert("property_contracts", {
      ...own,
      unit_id: unit,
      tenant_name: "Tenant",
      start_date: "2026-01-01",
      rental_amount: 100,
      ...over,
    });
  const contract = await lease();
  const month = (number: number, over: Row = {}) =>
    insert("property_monthly_ledger", {
      ...own,
      contract_id: contract,
      unit_id: unit,
      year: 2026,
      month: number,
      expected_amount: 100,
      ...over,
    });
  const planned = (row: number | null, number: number, over: Row = {}) =>
    insert("property_payments", {
      ...own,
      contract_id: contract,
      unit_id: unit,
      ledger_row_id: row,
      cash_account_id: cash,
      amount: 100,
      payment_date: "2026-03-10",
      for_year: 2026,
      for_month: number,
      payment_group_id: `${w.tag}G`,
      posting_status: "SCHEDULED",
      ...over,
    });
  const reference = {
    id: contract,
    companyId: w.companyId,
    unitId: unit,
    rentalAmount: "100",
    currency: "USD",
    startDate: "2026-01-01",
  };
  const post = (paymentDate = "2026-03-10", asOf = "2026-03-31") =>
    postScheduledGroup(
      ...([w.companyId, w.companyId, module, reference, null, `${w.tag}G`, paymentDate, asOf, cash, "USD"] as const),
      ...(["1", null, "Rent Expense - Shops", "Rental Income", false] as const)
    );
  const vouchers = () => w.q("SELECT id FROM vouchers WHERE company_id = $1 AND deleted_at IS NULL", [w.companyId]);
  return { cash, unit, contract, lease, month, planned, reference, post, vouchers };
}

const erp = <T>(work: (w: FactoryWorld) => Promise<T>) => withFactoryWorld(work, { companyType: "erp" });

describe("posting planned rent", () => {
  it.each<[string, number[], Row, [string?, string?], string]>([
    ["the date is not a real day", [3], {}, ["2026-02-30"], "RENTAL_SCHEDULED_PAYMENT_DATE_INVALID"],
    ["it is not due yet", [3], {}, ["2026-03-10", "2026-03-09"], "RENTAL_SCHEDULED_PAYMENT_NOT_YET_DUE"],
    ["one row has another date", [3], { payment_date: "2026-03-11" }, [], "GROUP_CHANGED_OR_PARTIALLY_POSTED"],
    ["one month is planned twice", [3, 3], {}, [], "RENTAL_SCHEDULED_PAYMENT_DUPLICATE_MONTH"],
    ["the row is for another month", [3], { for_month: 4 }, [], "RENTAL_SCHEDULED_PAYMENT_MONTH_CHANGED"],
  ])("posts nothing when %s", async (_name, months, over, dates, message) => {
    await erp(async (w) => {
      const home = await rented(w);
      const row = await home.month(3);
      for (const month of months) await home.planned(row, month, over);
      await expect(home.post(...dates)).rejects.toThrow(message);
      expect(await home.vouchers()).toEqual([]);
      expect(
        await w.q("SELECT DISTINCT posting_status AS s FROM property_payments WHERE company_id = $1", [w.companyId])
      ).toEqual([{ s: "SCHEDULED" }]);
    });
  });

  it("posts nothing when the month belongs to another contract, and a posted group only once", async () => {
    await erp(async (w) => {
      const home = await rented(w);
      const elsewhere = await home.month(3, { contract_id: await home.lease() });
      const payment = await home.planned(elsewhere, 3);
      await expect(home.post()).rejects.toThrow("RENTAL_SCHEDULED_PAYMENT_MONTH_MISSING");
      expect(await home.vouchers()).toEqual([]);
      await w.q("UPDATE property_payments SET ledger_row_id = $2 WHERE id = $1", [payment, await home.month(3)]);
      await home.post();
      const once = await home.vouchers();
      expect(once).toHaveLength(1);
      await home.post();
      expect(await home.vouchers()).toEqual(once);
    });
  });
});

describe("taking a rent payment", () => {
  it("answers a repeated request with its first payment and refuses the same request for another amount", async () => {
    await erp(async (w) => {
      const home = await rented(w);
      const pay = (over: object = {}) =>
        allocateRentalPaymentGroup({
          companyId: w.companyId,
          contractCompanyId: w.companyId,
          module: "ERP",
          contract: home.reference,
          unit: null,
          cashAccountId: home.cash,
          amount: "100",
          paymentDate: "2026-03-10",
          clientDate: "2026-03-10",
          currency: "USD",
          exchangeRate: "1",
          notes: null,
          shopExpenseAccountName: "Rent Expense - Shops",
          incomeAccountName: "Rental Income",
          clientRequestId: `${w.tag}-request`,
          ...over,
        });
      const first = await pay();
      const again = await pay();
      expect([first.replayed, again.replayed]).toEqual([false, true]);
      expect(again.scheduledRows.map((row) => row.id)).toEqual(first.scheduledRows.map((row) => row.id));
      const booked = await home.vouchers();
      const refused: [object, string, number][] = [
        [{ amount: "90" }, "RENTAL_PAYMENT_IDEMPOTENCY_CONFLICT", 409],
        [{ amount: "0" }, "RENTAL_PAYMENT_AMOUNT_MUST_BE_POSITIVE", 400],
        [{ currency: "ZMW" }, "Kwacha rental payments must use the contract currency", 409],
        [{ contract: { ...home.reference, startDate: "2026-13-01" } }, "RENTAL_CONTRACT_BILLING_START_INVALID", 409],
        [{ amount: "100000", clientRequestId: null }, "RENTAL_PAYMENT_ALLOCATION_INCOMPLETE", 409],
      ];
      for (const [over, message, status] of refused) {
        const error = await pay(over).catch((caught: unknown) => caught);
        expect(error).toMatchObject({ message: expect.stringContaining(message), status });
      }
      expect(await home.vouchers()).toEqual(booked);
    });
  });

  it("a batch reports the contract it cannot find and still takes the others", async () => {
    await erp(async (w) => {
      const home = await rented(w);
      const item = (contractId: number, over: object = {}) => ({
        contractId,
        amount: "100",
        paymentDate: "2026-03-10",
        cashAccountId: home.cash,
        currency: "USD",
        ...over,
      });
      const items = [item(2_147_483_000), item(home.contract), item(home.contract, { paymentDate: "2026-02-30" })];
      const res = await w.agent.post("/api/erp/rental/payments/bulk").send({ items });
      expect(res.status, res.text).toBe(200);
      const text = JSON.stringify(res.body);
      expect(text).toContain("Contract not found");
      expect(text).toContain("RENTAL_PAYMENT_DATE_INVALID");
      expect(
        await w.q("SELECT amount::int AS amount FROM property_payments WHERE company_id = $1", [w.companyId])
      ).toEqual([{ amount: 100 }]);
    });
  });

  it("a properties batch with another company's cash account is refused as a whole", async () => {
    await withFactoryWorld(
      async (w) => {
        const home = await rented(w, "PROPERTIES");
        const other = await rowInserter(w.one)("companies", { code: `${w.tag}O`, name: `${w.tag}O` });
        const foreign = await ledgerOf(w, `${w.tag}F`, "Cash", { company_id: other });
        const items = [home.cash, foreign].map((cashAccountId) => ({
          contractId: home.contract,
          amount: "100",
          paymentDate: "2026-03-10",
          cashAccountId,
        }));
        const res = await w.agent.post("/api/properties/rental/payments/bulk").send({ items });
        expect(res.status).toBe(400);
        expect(await w.q("SELECT id FROM property_payments WHERE company_id = $1", [w.companyId])).toEqual([]);
      },
      { companyType: "properties" }
    );
  });
});

describe("deleting a rent payment", () => {
  it("removes its clearing and prepaid repair vouchers and reopens the guarantee", async () => {
    await erp(async (w) => {
      const home = await rented(w);
      await w.q("UPDATE property_contracts SET guarantee_posted_to_statement = true WHERE id = $1", [home.contract]);
      const row = await home.month(3);
      const payment = await home.planned(row, 3, { notes: "[Guarantee Received]" });
      await home.post();
      const [{ voucher_id: main }] = await w.q<{ voucher_id: number }>(
        "SELECT voucher_id FROM property_payments WHERE id = $1",
        [payment]
      );
      const prepaid = await ledgerOf(w, `${w.tag}PRE`, "Asset");
      const pair = (number: string) =>
        voucherOf(
          w,
          [
            [prepaid, "100.00", "0"],
            [home.cash, "0", "100.00"],
          ],
          { voucher_number: number }
        );
      const kept = await pair(`${w.tag}KEEP`);
      await pair(`AP-CLEAR-${main}`);
      await pair(`LEGACY-PREPAID-REC-${w.companyId}-${row}`);
      const res = await w.agent.delete(`/api/erp/rental/payments/${payment}`);
      expect(res.status, res.text).toBe(200);
      expect(await home.vouchers()).toEqual([{ id: kept }]);
      expect(
        await w.q("SELECT guarantee_posted_to_statement AS posted FROM property_contracts WHERE id = $1", [
          home.contract,
        ])
      ).toEqual([{ posted: false }]);
      expect(await w.q("SELECT id FROM property_payments WHERE id = $1", [payment])).toEqual([]);
    });
  });
});

describe("the rent control accounts", () => {
  const control = (w: FactoryWorld) =>
    db.transaction((tx) => findOrCreateLedgerAccount(tx, w.companyId, "Rent Payable", "Liability", "ACCR-RENT-PAY"));
  it("two accounts for one control, or one of another type, stop the posting", async () => {
    await erp(async (w) => {
      const first = await ledgerOf(w, "ACCR-RENT-PAY-1", "Expense", { name: `${w.tag}1` });
      await expect(control(w)).rejects.toThrow("RENTAL_CONTROL_ACCOUNT_INVALID");
      await ledgerOf(w, "ACCR-RENT-PAY-2", "Liability", { name: `${w.tag}2` });
      await expect(control(w)).rejects.toThrow("More than one live rental control account matches ACCR-RENT-PAY");
      expect(await w.q("SELECT account_type AS type FROM ledger_accounts WHERE id = $1", [first])).toEqual([
        { type: "Expense" },
      ]);
    });
  });
  it("a plain rent account that has another type is used as it is", async () => {
    await erp(async (w) => {
      const id = await ledgerOf(w, `${w.tag}INC`, "Income", { name: "Rental Income" });
      const used = await db.transaction((tx) =>
        findOrCreateLedgerAccount(tx, w.companyId, "Rental Income", "Indirect Income", "RENT-INC")
      );
      expect(used).toBe(id);
      expect(await w.q("SELECT account_type AS type FROM ledger_accounts WHERE id = $1", [id])).toEqual([
        { type: "Income" },
      ]);
    });
  });
});
