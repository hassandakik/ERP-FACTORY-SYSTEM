import { describe, expect, it } from "vitest";
import {
  ledgerVoucherKinds,
  ledgerVoucherValues,
  prepareLedgerVoucherLines,
  readLedgerVoucherPeriod,
} from "@/pages/ledger-vouchers/ledgerVoucherHeaders";
import type { LedgerVouchersData } from "@/pages/ledger-vouchers/LedgerVouchersHelpers";
import { applyLoadedColumnHeaders, loadedColumnFacet } from "@shared/loadedColumnHeaders";

const scope = { companyId: 12, accountId: 55, year: 2026, month: 10, startDate: "2026-10-01", endDate: "2026-10-31" };
const base = {
  companyId: 12,
  account: { id: 55, code: "4001", name: "Test Ledger" },
  startDate: scope.startDate,
  endDate: scope.endDate,
  month: 10,
  monthName: "October",
  year: 2026,
  openingBalance: 100,
  vouchers: [],
  totals: { debit: 0, credit: 0 },
  closingBalance: 100,
} satisfies LedgerVouchersData;

describe("Shared ERP ledger vouchers column filters", () => {
  it("finds late transactions without changing balances or removing hidden credits from their calculation", () => {
    const records = Array.from({ length: 550 }, (_, index) => ({
      id: index + 1,
      voucherId: index + 1,
      date: index < 548 ? "2026-10-14" : "2026-10-20",
      companyId: 12,
      particulars: index === 549 ? "Late receipt [100]" : "Warehouse",
      voucherType: index === 549 ? "Receipt" : "Journal",
      voucherNumber: index === 0 ? "FACTORY-COMM-1" : `JV-${index}`,
      createdAt: "2026-10-14T12:00:00Z",
      debit: 0,
      credit: index === 0 ? 50 : 1,
      runningBalance: 150 + index,
    }));
    const data = { ...base, vouchers: records, totals: { debit: 0, credit: 599 }, closingBalance: 699 };
    const full = prepareLedgerVoucherLines(readLedgerVoucherPeriod(data, scope));
    const result = applyLoadedColumnHeaders<(typeof full)[number], keyof typeof ledgerVoucherValues>(
      full,
      {
        filters: {},
        conditions: {
          date: { operator: "gte", value: "2026-10-20" },
          particulars: { operator: "contains", value: "[100]" },
        },
      },
      ledgerVoucherValues,
      ledgerVoucherKinds
    );
    expect(full).toHaveLength(549);
    expect(full[0]?.runningBalance).toBe(151);
    expect(result.map((r) => [r.voucherId, r.runningBalance])).toEqual([[550, 699]]);
    expect(data.closingBalance).toBe(699);
    expect(data.vouchers).toHaveLength(550);
    expect(
      loadedColumnFacet<(typeof full)[number], keyof typeof ledgerVoucherValues>(
        full,
        { filters: { kind: { mode: "include", values: ["Receipt"] } } },
        ledgerVoucherValues,
        "particulars",
        ledgerVoucherKinds
      )
    ).toEqual(["Late receipt [100]"]);
  });

  it("rejects wrong company, account, month, mismatched row and page-shaped payloads", () => {
    for (const body of [
      null,
      { ...base, companyId: 13 },
      { ...base, month: 11 },
      { ...base, startDate: "2026-10-02" },
      { ...base, endDate: "2026-10-30" },
      { ...base, account: { id: 56 } },
      { ...base, vouchers: [{ companyId: 13 }] },
      { data: [], total: 550 },
    ]) {
      expect(() => readLedgerVoucherPeriod(body, scope)).toThrow("complete ledger period");
    }
    expect(readLedgerVoucherPeriod(base, scope)).toBe(base);
  });
});
