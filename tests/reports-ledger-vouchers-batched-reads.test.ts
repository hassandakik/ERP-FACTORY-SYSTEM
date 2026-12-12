/**
 * The ledger voucher drill-down (/api/reports/ledger-vouchers) and monthly
 * summary against the real database in one rolled-back transaction: the
 * opening balance is summed in SQL (deleted and optional vouchers
 * excluded), each line's particulars come from its supplier,
 * location, narration or first contra account, and those lookups take one
 * query each however many lines the month has.
 */
import { describe, expect, it } from "vitest";

import { recordWorldQueries } from "./helpers/recordWorldQueries";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

let seq = 0;

interface LedgerLine {
  date: string;
  particulars: string;
  debit: number;
  credit: number;
  runningBalance: number;
}

async function seedLedger(w: FactoryWorld) {
  const ledger = (name: string, opening = "0", side: string | null = null) =>
    w.one(
      `INSERT INTO ledger_accounts (company_id, code, name, account_type, opening_balance, opening_balance_side)
       VALUES ($1, $2, $3, 'Asset', $4, $5) RETURNING id`,
      [w.companyId, `${w.tag}-${++seq}`, name, opening, side]
    );
  const account = await ledger("Statement ledger", "10", "Dr");
  const cashBox = await ledger("Cash Box");
  const bankTwo = await ledger("Bank Two");
  const supplier = (name: string) =>
    w.one(`INSERT INTO suppliers (company_id, code, legal_name, email) VALUES ($1, $2, $3, '') RETURNING id`, [
      w.companyId,
      `${w.tag}-${++seq}`,
      name,
    ]);
  const acme = await supplier("Acme Ltd");
  const beta = await supplier("Beta Freight");
  const voucher = (date: string, extra: { locationId?: number; deleted?: boolean; optional?: boolean } = {}) =>
    w.one(
      `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, total_amount, location_id,
                             deleted_at, optional)
       VALUES ($1, $2, 'Journal', $3, 0, $4, $5, $6) RETURNING id`,
      [
        w.companyId,
        `${w.tag}-V${++seq}`,
        date,
        extra.locationId ?? null,
        extra.deleted ? new Date() : null,
        extra.optional ?? false,
      ]
    );
  const entry = (
    voucherId: number,
    ledgerId: number,
    debit: string,
    credit: string,
    extra: { supplierId?: number; narration?: string } = {}
  ) =>
    w.q(
      `INSERT INTO voucher_entries (voucher_id, ledger_account_id, debit_amount, credit_amount, supplier_id, narration)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [voucherId, ledgerId, debit, credit, extra.supplierId ?? null, extra.narration ?? null]
    );

  // Before March: 0.10 + 0.20 debit count; deleted and optional vouchers do not.
  await entry(await voucher("2026-02-10"), account, "0.10", "0");
  await entry(await voucher("2026-02-11"), account, "0.20", "0");
  await entry(await voucher("2026-02-12", { deleted: true }), account, "99", "0");
  await entry(await voucher("2026-02-13", { optional: true }), account, "77", "0");

  const v1 = await voucher("2026-03-02");
  await entry(v1, account, "0", "100", { supplierId: acme });
  const v2 = await voucher("2026-03-03");
  await entry(v2, account, "0", "5", { supplierId: beta });
  const v3 = await voucher("2026-03-04");
  await entry(v3, account, "0", "6", { supplierId: acme });
  const v4 = await voucher("2026-03-05", { locationId: w.locationId });
  await entry(v4, account, "20", "0");
  const v5 = await voucher("2026-03-06");
  await entry(v5, account, "0", "1", { narration: "Rent for March paid in cash at the front office, receipt 42" });
  const v6 = await voucher("2026-03-07");
  await entry(v6, account, "7", "0");
  await entry(v6, cashBox, "0", "3");
  await entry(v6, bankTwo, "0", "4");
  const v7 = await voucher("2026-03-08");
  await entry(v7, account, "2", "0");
  const v8 = await voucher("2026-03-09");
  await entry(v8, account, "0.30", "0");
  await entry(v8, bankTwo, "0", "0.30");
  // Outside the month.
  await entry(await voucher("2026-04-01"), account, "50", "0");
  return { account };
}

describe("ledger voucher drill-down", () => {
  it("returns each line's particulars and running balance with one lookup query per kind", () =>
    withFactoryWorld(async (w) => {
      const { account } = await seedLedger(w);
      let body: {
        openingBalance: number;
        closingBalance: number;
        totals: unknown;
        vouchers: LedgerLine[];
      } = { openingBalance: 0, closingBalance: 0, totals: null, vouchers: [] };
      const issued = await recordWorldQueries(w.client, async () => {
        const res = await w.agent.get(`/api/reports/ledger-vouchers/${account}/2026/3`).expect(200);
        body = res.body;
      });

      expect(body.openingBalance).toBe(-10.3);
      expect(
        body.vouchers.map((line) => [line.date, line.particulars, line.debit, line.credit, line.runningBalance])
      ).toEqual([
        ["2026-03-02", "Acme Ltd", 0, 100, 89.7],
        ["2026-03-03", "Beta Freight", 0, 5, 94.7],
        ["2026-03-04", "Acme Ltd", 0, 6, 100.7],
        ["2026-03-05", "Yard", 20, 0, 80.7],
        ["2026-03-06", "Rent for March paid in cash at the front office, r", 0, 1, 81.7],
        ["2026-03-07", "Cash Box", 7, 0, 74.7],
        ["2026-03-08", "Multiple Accounts", 2, 0, 72.7],
        ["2026-03-09", "Bank Two", 0.3, 0, 72.4],
      ]);
      expect(body.totals).toEqual({ debit: 29.3, credit: 112 });
      expect(body.closingBalance).toBe(72.4);

      const count = (pattern: RegExp) => issued.filter((sql) => pattern.test(sql)).length;
      expect(count(/from "suppliers"/i)).toBe(1);
      expect(count(/from "locations" where "locations"\."id" in/i)).toBe(1);
      expect(count(/from "voucher_entries" inner join "ledger_accounts"/i)).toBe(1);
    }));

  it("opens the monthly summary from the same SQL-summed history", () =>
    withFactoryWorld(async (w) => {
      const { account } = await seedLedger(w);
      const res = await w.agent
        .get(`/api/reports/ledger-monthly-summary/${account}`)
        .query({ startDate: "2026-03-01", endDate: "2026-12-31" })
        .expect(200);
      expect(res.body.openingBalance).toBe(-10.3);
      expect(res.body.months[2]).toMatchObject({ debit: 29.3, credit: 112, closingBalance: 72.4 });
      expect(res.body.months[3]).toMatchObject({ debit: 50, credit: 0, closingBalance: 22.4 });
    }));
});
