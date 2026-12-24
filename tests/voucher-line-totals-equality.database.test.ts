/**
 * The balance engine, the currency valuation and the currency summary add up
 * voucher lines per target before attributing them, and a read for a few ids
 * only touches those lines. Both must give, to the cent and row for row, what
 * attributing every company line on its own gives.
 */
import type { PoolClient } from "pg";
import { describe, expect, it } from "vitest";

import { db } from "../server/db";
import { HADI_ERP_RENT_MERGE } from "../server/services/rental/hadiRentExpenseConsolidation";
import { loadNativeMovements } from "../server/services/accounting/monetary-fx/monetaryFxValuationService";
import { getNetPositionCurrencySummary } from "../server/services/accounting/netPositionCurrency";
import { loadLines, type BalanceScope } from "../server/services/accounting/balances/ledgerBalanceEngineLiveVouchersOf";
import { seedMixedVoucherLedger, type MixedLedgerCompany } from "./helpers/mixedVoucherLedger";
import {
  readPerLineBalanceRows,
  readPerLineCurrencySummary,
  readPerLineNativeMovements,
  type ReferenceRow,
} from "./helpers/perLineBalanceReads";
import { withRolledBackPool } from "./helpers/routedPoolClient";

const PERIODS: Pick<BalanceScope, "asOf" | "from">[] = [
  {},
  { asOf: "2025-06-30" },
  { from: "2025-04-01", asOf: "2025-08-31" },
];

/** Amounts as plain numbers of cents-exact text, rows in a fixed order. */
function normalized(rows: readonly ReferenceRow[]) {
  return rows
    .map((row) =>
      Object.fromEntries(
        Object.entries(row).map(([key, value]) => [
          key,
          typeof value === "string" && /^-?\d+(\.\d+)?$/.test(value)
            ? value.replace(/\.?0+$/, (z) => (z.includes(".") ? "" : z))
            : value,
        ])
      )
    )
    .map((row) => JSON.stringify(row, Object.keys(row).sort()))
    .sort();
}

const expectedRows = (client: PoolClient, own: MixedLedgerCompany, period: (typeof PERIODS)[number]) =>
  readPerLineBalanceRows(client, [own.companyId, period.asOf ?? null, period.from ?? null]);

describe("voucher lines summed per target", () => {
  it("gives every company balance row the per-line attribution gives", () =>
    withRolledBackPool(async (client) => {
      const { main, other } = await seedMixedVoucherLedger(client);
      for (const own of [main, other]) {
        for (const period of PERIODS) {
          const expected = await expectedRows(client, own, period);
          expect(new Set(expected.map((row) => row.kind)).size).toBe(9);
          const actual = await loadLines(db, { companyId: own.companyId, ...period });
          expect(normalized(actual)).toEqual(normalized(expected));
        }
      }
    }));

  it("gives a read for some ids exactly their rows, for every kind of party", () =>
    withRolledBackPool(async (client) => {
      const { main, other } = await seedMixedVoucherLedger(client);
      const requests: [NonNullable<BalanceScope["kind"]>, number[]][] = [
        ["ledger", main.ledgers],
        ["missingAccount", other.ledgers.slice(0, 3)],
        ["bank", main.banks],
        ["fixedAsset", main.assets],
        ["supplier", main.suppliers],
        ["employee", main.employees],
        ["factorySupplier", main.factorySuppliers],
        ["customer", main.customers],
      ];
      for (const period of PERIODS) {
        const all = await expectedRows(client, main, period);
        for (const [kind, ids] of requests) {
          for (const requested of [...ids.map((id) => [id]), ids]) {
            const expected = all.filter((row) => row.kind === kind && requested.includes(row.target_id as number));
            const actual = await loadLines(db, { companyId: main.companyId, ...period, kind, ids: requested });
            expect(normalized(actual), `${kind} ${requested.join(",")}`).toEqual(normalized(expected));
          }
        }
        const unassigned = await loadLines(db, { companyId: main.companyId, ...period, kind: "unassigned" });
        expect(normalized(unassigned)).toEqual(normalized(all.filter((row) => row.kind === "unassigned")));
      }
    }));

  it("keeps the retired rent account's lines on the account it was merged into", () =>
    withRolledBackPool(async (client) => {
      const { companyId, legacyLedgerId, targetLedgerId } = HADI_ERP_RENT_MERGE;
      await client.query(
        `INSERT INTO companies (id, code, name, company_type, base_currency) VALUES ($1, $2::varchar, $2::text, 'erp', 'USD')
         ON CONFLICT (id) DO NOTHING`,
        [companyId, `HRM${process.pid}`]
      );
      await client.query(
        `INSERT INTO ledger_accounts (id, company_id, code, name, account_type, active, is_hidden)
         VALUES ($1, $3, 'RENT-OLD', 'Old rent', 'Expense', false, true),
                ($2, $3, 'RENT-NEW', 'Rent', 'Expense', true, false)
         ON CONFLICT (id) DO UPDATE SET company_id = EXCLUDED.company_id, active = EXCLUDED.active,
           is_hidden = EXCLUDED.is_hidden, deleted_at = NULL, opening_balance = 0`,
        [legacyLedgerId, targetLedgerId, companyId]
      );
      await client.query(
        `WITH v AS (
           INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, total_amount)
           VALUES ($1, $2, 'Journal', '2025-03-01', 30) RETURNING id
         )
         INSERT INTO voucher_entries (voucher_id, company_id, ledger_account_id, debit_amount, credit_amount)
         SELECT v.id, $1, x.id, x.amount, 0 FROM v, (VALUES ($3::int, 10), ($4::int, 20)) x(id, amount)`,
        [companyId, `HRM-${process.pid}`, legacyLedgerId, targetLedgerId]
      );
      const rows = await loadLines(db, { companyId, kind: "ledger", ids: [targetLedgerId] });
      expect(rows).toEqual([expect.objectContaining({ target_id: targetLedgerId, period_debit: "30.00" })]);
      expect(await loadLines(db, { companyId, kind: "ledger", ids: [legacyLedgerId] })).toEqual([]);
    }));

  it("values the same native, historical and unresolved amounts per currency", () =>
    withRolledBackPool(async (client) => {
      const { main, other } = await seedMixedVoucherLedger(client);
      for (const own of [main, other]) {
        for (const day of ["2025-05-31", "2026-01-01"]) {
          const expected = await readPerLineNativeMovements(client, [own.companyId, day]);
          expect(new Set(expected.map((row) => row.entry_currency))).toEqual(
            new Set(["USD", "CFA", "EUR", "__UNRESOLVED__"])
          );
          const actual = await db.transaction((tx) => loadNativeMovements(tx, own.companyId, day));
          expect(actual.every((row) => row.manual_fx_book_override === false)).toBe(true);
          expect(normalized(actual.map(({ manual_fx_book_override: _flag, ...row }) => row))).toEqual(
            normalized(expected)
          );
        }
      }
    }));

  it("summarises the same currency provenance", () =>
    withRolledBackPool(async (client) => {
      const { main } = await seedMixedVoucherLedger(client);
      for (const toDate of [null, "2025-07-15"]) {
        const expected = await readPerLineCurrencySummary(client, [main.companyId, toDate]);
        const unresolved = expected.find((row) => row.currency === "__UNRESOLVED_LEGACY__");
        const summary = await getNetPositionCurrencySummary(main.companyId, toDate);
        expect(String(summary.unresolvedLegacyEntryCount)).toBe(unresolved?.unresolved_count);
        expect(Number(summary.unresolvedLegacyRawNet)).toBe(Number(unresolved?.unresolved_raw_net));
        const resolved = expected.filter((row) => row !== unresolved);
        const total = (key: string) => resolved.reduce((sum, row) => sum + Math.round(Number(row[key]) * 100), 0);
        expect(Math.round(Number(summary.historicalBaseDebitTotal) * 100)).toBe(total("base_debit"));
        expect(Math.round(Number(summary.historicalBaseCreditTotal) * 100)).toBe(total("base_credit"));
        // The report shows XOF as CFA.
        for (const [code, stored] of [
          ["CFA", ["CFA", "XOF"]],
          ["EUR", ["EUR"]],
        ] as const) {
          const rows = resolved.filter((row) => stored.some((name) => name === String(row.currency).trim()));
          const native = (key: string) => rows.reduce((sum, row) => sum + Math.round(Number(row[key]) * 100), 0);
          expect(Math.round(Number(summary.nativeDebitByCurrency[code] ?? 0) * 100)).toBe(native("native_debit"));
          expect(Math.round(Number(summary.nativeCreditByCurrency[code] ?? 0) * 100)).toBe(native("native_credit"));
        }
      }
    }));
});
