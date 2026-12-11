import { describe, expect, it, vi } from "vitest";
import { reportSourceRequestSchema, REPORT_SOURCE_IDS } from "../shared/reportBuilder/dataSources";
import {
  createTenantDatabaseScope,
  runWithDatabaseScopeRuntimeContext,
} from "../server/services/security/databaseScopeRuntimeContext";

const { transaction, execute, getPartyBalances } = vi.hoisted(() => ({
  transaction: vi.fn(),
  execute: vi.fn(),
  getPartyBalances: vi.fn(),
}));
vi.mock("../server/db", () => ({ db: { transaction } }));
vi.mock("../server/services/accounting/balances/ledgerBalanceEngine", () => ({ getPartyBalances }));
vi.mock("../server/services/accounting/balances/ledgerBalanceEngineLiveVouchersOf", async () => {
  const { sql } = await import("drizzle-orm");
  return { customerLinksCte: () => sql`customer_links AS (SELECT NULL::integer AS ledger_account_id WHERE false)` };
});

import {
  authorizeReportSource,
  listReportSourceDescriptors,
  readReportSource,
} from "../server/services/reportBuilder/source-engine/sourceEngine";

const allow = { canRead: async () => true };
const scoped = <T>(work: () => T) =>
  runWithDatabaseScopeRuntimeContext(createTenantDatabaseScope(1, [2], "authorized-companies"), work);
const base = {
  source: "account-balances",
  companyIds: [1],
  accountKind: "ledger",
  recordIds: [42],
  asOf: "2026-11-24",
};

describe("report source contract", () => {
  it("lists every registered source once", () => {
    const descriptors = listReportSourceDescriptors();
    expect(descriptors.map((d) => d.id).sort()).toEqual([...REPORT_SOURCE_IDS].sort());
    for (const descriptor of descriptors) {
      expect(new Set(descriptor.columns.map((column) => column.key)).size).toBe(descriptor.columns.length);
    }
  });
  it.each([
    { ...base, asOf: "2026-02-30" },
    { ...base, companyIds: [1, 1] },
    { ...base, recordIds: [] },
    { ...base, recordIds: [42, 42] },
    { ...base, companyRecords: [{ companyId: 1, recordIds: [42] }] },
    { ...base, recordIds: undefined, companyRecords: [{ companyId: 2, recordIds: [42] }] },
    { ...base, sql: "SELECT * FROM users" },
    { ...base, from: "2026-11-25" },
    { source: "erp-containers", companyIds: [1], asOf: "2026-11-24" },
    { source: "posted-voucher-lines", companyIds: [1] },
  ])("rejects invalid or unsupported request %j", (input) => {
    expect(reportSourceRequestSchema.safeParse(input).success).toBe(false);
  });
  it("rejects unauthenticated, unauthorized company and source permission before reads", async () => {
    const request = reportSourceRequestSchema.parse(base);
    await expect(authorizeReportSource(request, allow)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await scoped(() =>
      expect(authorizeReportSource({ ...request, companyIds: [3] }, allow)).rejects.toMatchObject({ code: "FORBIDDEN" })
    );
    await scoped(() =>
      expect(authorizeReportSource(request, { canRead: async () => false })).rejects.toMatchObject({
        code: "FORBIDDEN",
      })
    );
    await runWithDatabaseScopeRuntimeContext(createTenantDatabaseScope(1, [2]), () =>
      expect(authorizeReportSource({ ...request, companyIds: [2] }, allow)).rejects.toMatchObject({ code: "FORBIDDEN" })
    );
  });
});

describe("report source read path", () => {
  it("reuses canonical balances, retains real zero, and requests a read-only transaction", async () => {
    transaction.mockReset().mockImplementation((work) => work({ execute }));
    execute.mockReset().mockResolvedValue({ rows: [{ id: 42 }] });
    getPartyBalances.mockReset().mockResolvedValue({
      parties: [
        {
          id: 42,
          kind: "ledger",
          name: "Synthetic account",
          code: null,
          accountType: null,
          deleted: false,
          linkedLedgerAccountId: null,
          openingSideAssumed: false,
          masterOpening: "0.00",
          carriedForward: "0.00",
          opening: "0.00",
          periodDebit: "0.00",
          periodCredit: "0.00",
          closing: "0.00",
          historicalBaseClosing: "0.00",
        },
      ],
    });
    const result = await scoped(() => readReportSource(base, allow));
    expect(result.rows[0]).toMatchObject({ companyId: 1, recordId: 42, closing: "0.00", currency: "USD" });
    expect(getPartyBalances).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ ids: [42], companyId: 1, memo: false })
    );
    expect(transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: "repeatable read",
      accessMode: "read only",
    });
    getPartyBalances.mockResolvedValue({ parties: [] });
    await scoped(() => expect(readReportSource(base, allow)).rejects.toMatchObject({ code: "MISSING_RECORD" }));
    execute.mockResolvedValue({ rows: [] });
    await scoped(() => expect(readReportSource(base, allow)).rejects.toMatchObject({ code: "MISSING_RECORD" }));
  });
  it("reads distinct account IDs from separate authorized companies", async () => {
    transaction.mockReset().mockImplementation((work) => work({ execute }));
    execute
      .mockReset()
      .mockResolvedValueOnce({ rows: [{ id: 42 }] })
      .mockResolvedValueOnce({ rows: [{ id: 56 }] });
    getPartyBalances.mockReset().mockImplementation(async (_tx, query) => ({
      parties: [
        {
          id: query.ids[0],
          kind: "ledger",
          name: "Synthetic",
          code: null,
          accountType: null,
          deleted: false,
          linkedLedgerAccountId: null,
          openingSideAssumed: false,
          masterOpening: "0.00",
          carriedForward: "0.00",
          opening: "0.00",
          periodDebit: "0.00",
          periodCredit: "0.00",
          closing: "0.00",
          historicalBaseClosing: "0.00",
        },
      ],
    }));
    const result = await scoped(() =>
      readReportSource(
        {
          ...base,
          companyIds: [1, 2],
          recordIds: undefined,
          companyRecords: [
            { companyId: 1, recordIds: [42] },
            { companyId: 2, recordIds: [56] },
          ],
        },
        allow
      )
    );
    expect(result.rows.map((row) => [row.companyId, row.recordId])).toEqual([
      [1, 42],
      [2, 56],
    ]);
  });
  it("reads mixed account kinds with identical numeric IDs as separate canonical records", async () => {
    transaction.mockReset().mockImplementation((work) => work({ execute }));
    execute.mockReset().mockResolvedValue({ rows: [{ id: 42 }] });
    getPartyBalances.mockReset().mockImplementation(async (_tx, query) => ({
      parties: [
        {
          id: 42,
          kind: query.kind,
          name: "Synthetic",
          code: null,
          accountType: null,
          deleted: false,
          linkedLedgerAccountId: null,
          openingSideAssumed: false,
          masterOpening: "0.00",
          carriedForward: "0.00",
          opening: "0.00",
          periodDebit: "0.00",
          periodCredit: "0.00",
          closing: "0.00",
          historicalBaseClosing: "0.00",
        },
      ],
    }));
    const result = await scoped(() =>
      readReportSource(
        {
          source: "account-balances",
          companyIds: [1, 2],
          asOf: "2026-11-24",
          accountSelections: [
            { companyId: 1, accountKind: "ledger", accountId: 42 },
            { companyId: 1, accountKind: "bank", accountId: 42 },
            { companyId: 2, accountKind: "customer", accountId: 42 },
          ],
        },
        allow
      )
    );
    expect(result.rows.map((r) => [r.companyId, r.kind, r.recordId])).toEqual([
      [1, "ledger", 42],
      [1, "bank", 42],
      [2, "customer", 42],
    ]);
    expect(getPartyBalances).toHaveBeenCalledTimes(3);
  });
  it("distinguishes legitimate empty results from required missing rows", async () => {
    transaction.mockReset().mockImplementation((work) => work({ execute }));
    execute.mockReset().mockResolvedValue({ rows: [] });
    const query = { source: "erp-containers", companyIds: [1, 2] };
    const result = await scoped(() => readReportSource(query, allow));
    expect(result.emptyCompanyIds).toEqual([1, 2]);
    await scoped(() =>
      expect(readReportSource({ ...query, recordIds: [42] }, allow)).rejects.toMatchObject({ code: "MISSING_RECORD" })
    );
  });
  it("fails on row overflow rather than silently truncating", async () => {
    transaction.mockReset().mockImplementation((work) => work({ execute }));
    execute.mockReset().mockResolvedValue({ rows: [{ recordId: 1 }, { recordId: 2 }] });
    await scoped(() =>
      expect(readReportSource({ source: "erp-containers", companyIds: [1], maxRows: 1 }, allow)).rejects.toMatchObject({
        code: "SOURCE_LIMIT",
      })
    );
  });
});
