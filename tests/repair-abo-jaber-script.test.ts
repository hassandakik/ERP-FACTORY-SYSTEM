/**
 * The one-time ABO JABER payee reattribution
 * (scripts/repair-abo-jaber-supplier-attribution-20261015.ts), run against a
 * scripted transaction that answers its source queries the way company 12's
 * audited data did. A dry run posts nothing; an approved run posts one EUR
 * journal per reviewed container moving the payable from ABO JABER (#42) to the
 * ZIAD-linked goods supplier, numbered in the FACTORY-PAYABLE-RECLASS- family
 * the operational supplier views exclude (see
 * tests/factory-supplier-internal-journals-http.test.ts), and leaves ABO JABER
 * at zero; a rerun is a no-op and a changed balance is refused.
 */
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toMoney } from "../server/lib/money";
import { REVIEWED_IMPORT_PAYABLES } from "../scripts/reclassify-factory-import-payables-20261015";
import { defined } from "@shared/defined";

interface PostedLine {
  factorySupplierId?: number;
  debit?: string;
  credit?: string;
}
interface PostedVoucher {
  companyId: number;
  voucherNumber: string;
  currency: string;
  fxRateToUsd: string;
  lines: PostedLine[];
}

const state = vi.hoisted(() => ({ posted: [] as PostedVoucher[], balanceShift: 0 }));

vi.mock("../server/db", () => ({ db: { transaction: (work: (tx: unknown) => unknown) => work(tx) }, pool: {} }));
vi.mock("../server/services/security/databaseScopeRuntimeContext", () => ({
  createTenantDatabaseScope: () => ({}),
  runWithDatabaseScopeRuntimeContext: (_scope: unknown, work: () => unknown) => work(),
}));
vi.mock("../server/services/factory/factory-voucher-posting/factoryVoucherPosting", () => ({
  postFactoryVoucherTx: async (_tx: unknown, request: PostedVoucher) => {
    state.posted.push(request);
    return { id: 1 };
  },
}));

const JABER = 42;
const rows = REVIEWED_IMPORT_PAYABLES.filter((row) => row.originalSupplier === JABER);
const byContainer = new Map(rows.map((row) => [row.container, row]));
const dialect = new PgDialect();

function journalLines(debitSupplier: number, creditSupplier: number, eur: string, usd: string) {
  const common = {
    voucher_id: 1,
    currency: "EUR",
    optional: false,
    deleted_at: null,
    ledger_account_id: null,
    bank_account_id: null,
    supplier_id: null,
    employee_id: null,
    fixed_asset_id: null,
    transaction_currency: "EUR",
    historical_exchange_rate: "1.18",
  };
  return [
    {
      ...common,
      id: 1,
      factory_supplier_id: debitSupplier,
      debit_amount: usd,
      credit_amount: "0",
      transaction_debit_amount: eur,
      transaction_credit_amount: "0",
    },
    {
      ...common,
      id: 2,
      factory_supplier_id: creditSupplier,
      debit_amount: "0",
      credit_amount: usd,
      transaction_debit_amount: "0",
      transaction_credit_amount: eur,
    },
  ];
}

const tx = {
  execute: async (query: SQL) => {
    const { sql: text, params } = dialect.sqlToQuery(query);
    if (/SUM\(CASE WHEN e\.transaction_currency/.test(text)) {
      const moved = state.posted.flatMap((voucher) => voucher.lines).filter((line) => line.factorySupplierId === JABER);
      const eur = rows
        .reduce((total, row) => total.plus(row.eur), toMoney(0))
        .minus(moved.reduce((total, line) => total.plus(line.debit ?? 0), toMoney(0)));
      const usd = rows
        .reduce((total, row) => total.plus(row.usd), toMoney(0))
        .minus(
          moved.reduce(
            (total, line) =>
              total.plus(
                toMoney(line.debit ?? 0)
                  .times("1.18")
                  .toDecimalPlaces(2)
              ),
            toMoney(0)
          )
        );
      return { rows: [{ eur: eur.plus(state.balanceShift).toFixed(2), usd: usd.toFixed(2) }] };
    }
    if (/FROM factory_containers/.test(text)) {
      const row = defined(byContainer.get(Number(params[1])), "row");
      return { rows: [{ id: row.container, supplier_id: row.currentSupplier, deleted_at: null, company_id: 12 }] };
    }
    if (/FROM factory_suppliers/.test(text)) {
      return { rows: [{ id: Number(params[1]), parent_id: 43, company_id: 12 }] };
    }
    if (/AND e\.id=/.test(text)) {
      const row = defined(
        rows.find((candidate) => candidate.originalVoucher === Number(params[1])),
        "row"
      );
      return {
        rows: [
          {
            voucher_number: `FACTORY-IMPORT-${row.container}-1`,
            currency: "EUR",
            deleted_at: null,
            optional: false,
            factory_supplier_id: JABER,
            ledger_account_id: null,
            transaction_currency: "EUR",
            credit_amount: row.usd,
            transaction_credit_amount: row.eur,
            historical_exchange_rate: "1.18",
          },
        ],
      };
    }
    if (/^\s*SELECT id FROM vouchers/.test(text)) {
      return { rows: state.posted.filter((voucher) => voucher.voucherNumber === params[1]).map(() => ({ id: 1 })) };
    }
    if (/v\.voucher_number=/.test(text)) {
      const number = String(params[1]);
      const container = Number(number.split("-").at(-1));
      const row = defined(byContainer.get(container), "row");
      if (number.startsWith("FACTORY-PAYABLE-RECLASS-REV-")) {
        return { rows: journalLines(row.currentSupplier, JABER, row.eur, row.usd) };
      }
      if (
        number.startsWith("FACTORY-PAYABLE-RECLASS-JABER-") &&
        !state.posted.some((v) => v.voucherNumber === number)
      ) {
        return { rows: [] };
      }
      return { rows: journalLines(JABER, row.currentSupplier, row.eur, row.usd) };
    }
    throw new Error(`unexpected query: ${text}`);
  },
};

vi.spyOn(console, "log").mockImplementation(() => undefined);
const { repairAboJaberSupplierAttribution } = await import("../scripts/repair-abo-jaber-supplier-attribution-20261015");

beforeEach(() => {
  state.posted = [];
  state.balanceShift = 0;
});

describe("ABO JABER one-time payee reattribution", () => {
  it("only reports on a dry run", async () => {
    await expect(repairAboJaberSupplierAttribution(false)).resolves.toEqual({
      checked: 9,
      pending: 9,
      posted: 0,
      balanceEur: "41126.50",
    });
    expect(state.posted).toEqual([]);
  });

  it("moves each reviewed payable to its goods supplier in the excluded reclass family", async () => {
    await expect(repairAboJaberSupplierAttribution(true)).resolves.toEqual({
      checked: 9,
      pending: 0,
      posted: 9,
      balanceEur: "0.00",
    });
    expect(state.posted).toHaveLength(9);
    for (const voucher of state.posted) {
      const row = defined(byContainer.get(Number(voucher.voucherNumber.split("-").at(-1))), "row");
      expect(voucher.voucherNumber).toBe(`FACTORY-PAYABLE-RECLASS-JABER-20261015-${row.container}`);
      expect(voucher).toMatchObject({ companyId: 12, currency: "EUR", fxRateToUsd: "1.18" });
      expect(
        voucher.lines.map(({ factorySupplierId, debit, credit }) => ({ factorySupplierId, debit, credit }))
      ).toEqual([
        { factorySupplierId: JABER, debit: row.eur, credit: undefined },
        { factorySupplierId: row.currentSupplier, debit: undefined, credit: row.eur },
      ]);
    }

    // A rerun finds every correction in place and posts nothing more.
    await expect(repairAboJaberSupplierAttribution(true)).resolves.toMatchObject({ pending: 0, posted: 0 });
    expect(state.posted).toHaveLength(9);
  });

  it("refuses when ABO JABER's balance no longer matches the reviewed plan", async () => {
    state.balanceShift = 1;
    await expect(repairAboJaberSupplierAttribution(true)).rejects.toThrow("JABER_EXPECTED_BALANCE_CHANGED");
    expect(state.posted).toEqual([]);
  });
});
