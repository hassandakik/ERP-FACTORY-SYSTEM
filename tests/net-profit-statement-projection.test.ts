import { describe, expect, it } from "vitest";
import type { LedgerAccount } from "@shared/schema";
import {
  computeStats,
  type NetProfitSheetContext,
} from "../server/routes/net-profit-excel-sheets/netProfitExcelSheets";
import {
  NET_PROFIT_STATEMENT_BASIS,
  projectNetProfitStatement,
} from "../server/services/reports/netProfitStatementProjection";

function ledgerAccount(
  account: Pick<LedgerAccount, "id" | "name" | "code" | "accountType" | "subType">
): LedgerAccount {
  return {
    companyId: 1,
    parentId: null,
    openingBalance: "0",
    openingBalanceSide: null,
    openingBalanceNativeAmount: null,
    openingBalanceCurrency: null,
    openingBalanceHistoricalRate: null,
    openingBalanceBaseAmount: null,
    active: true,
    isHidden: false,
    deletedAt: null,
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    ...account,
  };
}

describe("net profit statement projection", () => {
  it("faithfully projects one canonical workbook result without raw voucher data", () => {
    const ctx: NetProfitSheetContext = {
      companyName: "Fixture",
      importChargesIds: new Set(),
      companyAccounts: [
        ledgerAccount({ id: 1, name: "Purchases", code: "PURCHASES", accountType: "Expense", subType: null }),
        ledgerAccount({ id: 2, name: "Direct", code: "DIRECT", accountType: "Direct Expense", subType: null }),
        ledgerAccount({ id: 3, name: "Other income", code: "OTHER", accountType: "Indirect Income", subType: null }),
      ],
    };
    const stats = computeStats(
      ctx,
      new Map([
        [1, { debit: 25, credit: 0 }],
        [2, { debit: 10, credit: 0 }],
        [3, { debit: 0, credit: 7 }],
      ]),
      100,
      20,
      30,
      false
    );
    const result = projectNetProfitStatement(stats, {
      companyId: 8,
      startDate: "2026-11-01",
      endDate: "2026-11-30",
      capturedAt: "2026-12-11T12:00:00.000Z",
      netPosition: 55,
    });
    expect(result).toMatchObject({
      basisVersion: NET_PROFIT_STATEMENT_BASIS,
      companyId: 8,
      currency: "USD",
      startDate: "2026-11-01",
      endDate: "2026-11-30",
      netPosition: 55,
      leftPane: { openingStock: { value: 20 }, purchaseAccounts: { total: 25 }, directExpenses: { total: 10 } },
      rightPane: { salesAccounts: { total: 100 }, closingStock: { value: 30 }, indirectIncomes: { total: 7 } },
    });
    expect(JSON.stringify(result)).not.toMatch(/voucher|description|contact|phone|email/i);
    expect(result.leftPane.netProfit).toBe(stats.netProfit);
  });
});
