/**
 * The one-time UK BASMA #38 reconciliation (scripts/repair-uk-basma-38-20261015.ts),
 * run against a scripted transaction that answers its source queries the way
 * company 12's audited data did. A dry run posts nothing; an approved run posts
 * exactly two balanced USD journals that touch only BASMA and the two named
 * ledgers, then verifies the supplier ledger reached 0.00; a rerun is a no-op;
 * changed source data, a half-applied correction and a failed post-check are
 * refused. Real postings are replaced by a recorder.
 */
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

interface PostedLine {
  ledgerAccountId?: number;
  factorySupplierId?: number;
  debit?: string;
  credit?: string;
}
interface PostedVoucher {
  companyId: number;
  voucherNumber: string;
  currency: string;
  lines: PostedLine[];
}

const state = vi.hoisted(() => ({
  posted: [] as PostedVoucher[],
  existing: [] as PostedVoucher[],
  ratePerKg: "0.8684",
  recordPostings: true,
}));

vi.mock("../server/db", () => ({ db: { transaction: (work: (tx: unknown) => unknown) => work(tx) }, pool: {} }));
vi.mock("../server/services/security/databaseScopeRuntimeContext", () => ({
  createTenantDatabaseScope: () => ({}),
  runWithDatabaseScopeRuntimeContext: (_scope: unknown, work: () => unknown) => work(),
}));
vi.mock("../server/services/factory/factory-voucher-posting/factoryVoucherPosting", () => ({
  postFactoryVoucherTx: async (_tx: unknown, request: PostedVoucher) => {
    if (state.recordPostings) state.posted.push(request);
    return { id: 1 };
  },
}));

const dialect = new PgDialect();
const voucherLine = (overrides: Record<string, unknown>) => ({
  deleted_at: null,
  optional: false,
  company_id: 12,
  currency: "USD",
  ...overrides,
});
const ORIGINAL_LINES: Record<number, unknown[]> = {
  9287: [
    voucherLine({
      voucher_id: 9287,
      voucher_number: "FACTORY-IMPORT-126-1",
      line_id: 32006,
      ledger_account_id: 814,
      factory_supplier_id: null,
      debit_amount: "14278.50",
      credit_amount: "0",
    }),
    voucherLine({
      voucher_id: 9287,
      voucher_number: "FACTORY-IMPORT-126-1",
      line_id: 32007,
      ledger_account_id: null,
      factory_supplier_id: 38,
      debit_amount: "0",
      credit_amount: "14278.50",
    }),
  ],
  9627: [
    voucherLine({
      voucher_id: 9627,
      voucher_number: "FACTORY-FREIGHT-85-1",
      line_id: 33102,
      ledger_account_id: 812,
      factory_supplier_id: null,
      debit_amount: "3361.00",
      credit_amount: "0",
    }),
    voucherLine({
      voucher_id: 9627,
      voucher_number: "FACTORY-FREIGHT-85-1",
      line_id: 33103,
      ledger_account_id: 805,
      factory_supplier_id: null,
      debit_amount: "0",
      credit_amount: "3361.00",
    }),
  ],
};

function repairRows() {
  let lineId = 90000;
  return [...state.existing, ...state.posted].flatMap((voucher, index) =>
    voucher.lines.map((line) => ({
      voucher_id: 80000 + index,
      voucher_number: voucher.voucherNumber,
      deleted_at: null,
      optional: false,
      currency: voucher.currency,
      line_id: ++lineId,
      ledger_account_id: line.ledgerAccountId ?? null,
      factory_supplier_id: line.factorySupplierId ?? null,
      bank_account_id: null,
      supplier_id: null,
      employee_id: null,
      fixed_asset_id: null,
      debit_amount: line.debit ?? "0",
      credit_amount: line.credit ?? "0",
    }))
  );
}

const tx = {
  execute: async (query: SQL) => {
    const { sql: text, params } = dialect.sqlToQuery(query);
    if (/FROM factory_suppliers/.test(text)) {
      return { rows: [{ id: 38, name: "UK BASMA", company_id: 12, opening_balance: "0" }] };
    }
    if (/FROM factory_containers/.test(text)) {
      const common = { company_id: 12, supplier_id: 38, deleted_at: null, currency_code: "USD" };
      return {
        rows: [
          {
            ...common,
            id: 85,
            container_number: "MSDU8616353",
            status: "OFFLOADED",
            total_kg: "1",
            rate_per_kg: "1",
            freight: "3361",
            freight_currency_code: "USD",
            freight_paid_by: "supplier",
            freight_account_id: 805,
            freight_supplier_id: null,
          },
          {
            ...common,
            id: 126,
            container_number: "FFAU5563078",
            status: "OFFLOADED",
            total_kg: "19038",
            rate_per_kg: state.ratePerKg,
            freight: "0",
            freight_currency_code: "USD",
            freight_paid_by: null,
            freight_account_id: null,
            freight_supplier_id: null,
          },
        ],
      };
    }
    if (/voucher_number IN/.test(text)) return { rows: repairRows() };
    if (/SUM\(COALESCE\(e\.credit_amount/.test(text)) {
      const credited = [...state.existing, ...state.posted]
        .flatMap((voucher) => voucher.lines)
        .filter((line) => line.factorySupplierId === 38)
        .reduce((total, line) => total + Number(line.credit ?? 0), 0);
      return { rows: [{ net: (-5615.1 + credited).toFixed(2) }] };
    }
    if (/v\.id=/.test(text)) return { rows: ORIGINAL_LINES[Number(params.at(-1))] ?? [] };
    throw new Error(`unexpected query: ${text}`);
  },
};

const { repairUkBasma38 } = await import("../scripts/repair-uk-basma-38-20261015");

beforeEach(() => {
  state.posted = [];
  state.existing = [];
  state.ratePerKg = "0.8684";
  state.recordPostings = true;
});

describe("UK BASMA one-time reconciliation", () => {
  it("only reports on a dry run", async () => {
    await expect(repairUkBasma38(false)).resolves.toEqual({
      checked: 2,
      pending: 2,
      posted: 0,
      baseBalance: "-5615.10",
    });
    expect(state.posted).toEqual([]);
  });

  it("posts exactly two balanced USD journals touching only BASMA and the named ledgers", async () => {
    await expect(repairUkBasma38(true)).resolves.toEqual({ checked: 2, pending: 0, posted: 2, baseBalance: "0.00" });
    expect(
      state.posted.map((voucher) => ({
        companyId: voucher.companyId,
        number: voucher.voucherNumber,
        currency: voucher.currency,
        lines: voucher.lines.map(({ ledgerAccountId, factorySupplierId, debit, credit }) => ({
          ledgerAccountId,
          factorySupplierId,
          debit,
          credit,
        })),
      }))
    ).toEqual([
      {
        companyId: 12,
        number: "FACTORY-BASMA-GOODS-CATCHUP-20261015-126",
        currency: "USD",
        lines: [
          { ledgerAccountId: 814, factorySupplierId: undefined, debit: "2254.10", credit: undefined },
          { ledgerAccountId: undefined, factorySupplierId: 38, debit: undefined, credit: "2254.10" },
        ],
      },
      {
        companyId: 12,
        number: "FACTORY-BASMA-FREIGHT-RECLASS-20261015-85",
        currency: "USD",
        lines: [
          { ledgerAccountId: 805, factorySupplierId: undefined, debit: "3361.00", credit: undefined },
          { ledgerAccountId: undefined, factorySupplierId: 38, debit: undefined, credit: "3361.00" },
        ],
      },
    ]);
  });

  it("does nothing when both corrections already exist", async () => {
    await repairUkBasma38(true);
    state.existing = state.posted;
    state.posted = [];
    await expect(repairUkBasma38(true)).resolves.toEqual({ checked: 2, pending: 0, posted: 0, baseBalance: "0.00" });
    expect(state.posted).toEqual([]);
  });

  it("refuses changed source data, a half-applied correction and a failed post-check", async () => {
    state.ratePerKg = "0.9";
    await expect(repairUkBasma38(true)).rejects.toThrow("BASMA_CONTAINER_SOURCE_CHANGED");
    expect(state.posted).toEqual([]);

    state.ratePerKg = "0.8684";
    await repairUkBasma38(true);
    state.existing = [state.posted[0]];
    state.posted = [];
    await expect(repairUkBasma38(true)).rejects.toThrow("BASMA_PARTIAL_CORRECTION_REQUIRES_REVIEW");

    // The journals did not land: the post-check must not report success.
    state.existing = [];
    state.recordPostings = false;
    await expect(repairUkBasma38(true)).rejects.toThrow("BASMA_REPAIR_POSTCHECK_FAILED");
  });
});
