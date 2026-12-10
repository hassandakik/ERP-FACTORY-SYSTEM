/**
 * Unit tests for the Agent Ledger Excel row builder extracted from
 * pages/Agents.tsx. Pins the header, FX-note row, opening-balance row, and
 * per-voucher row shapes of the exported statement.
 */
import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { buildAgentStatementExcelRows, buildAgentStatementWorkbook } from "./agentStatementExcel";
import { resolveUsdDisplayAmount } from "@/contexts/currencyDisplayFormatting";
import { computeRunningBalances, type Account, type GroupedVoucher } from "./agentStatementMath";

const projectAmount = (n: number) => n;

const account: Account = {
  id: "acc-1",
  accountId: 1,
  type: "customer",
  code: "C-1",
  name: "Alpha Agent",
  balance: 60,
  balanceSide: "Dr",
  active: true,
};

const vouchers: GroupedVoucher[] = [
  {
    voucherId: 91,
    voucherNumber: "JV-91",
    voucherType: "Journal",
    voucherDate: "2026-08-20",
    voucherDescription: "Agent sale",
    narration: "Agent sale",
    totalDebit: 30,
    totalCredit: 5,
  },
  {
    voucherId: 92,
    voucherNumber: "JV-92",
    voucherType: "Receipt",
    voucherDate: "2026-08-21",
    voucherDescription: "",
    narration: "Payment received",
    totalDebit: 0,
    totalCredit: 20,
  },
];

describe("buildAgentStatementExcelRows", () => {
  it("builds header, opening row, and voucher rows without an FX note", () => {
    const rows = buildAgentStatementExcelRows({
      account,
      vouchersWithBalance: computeRunningBalances(vouchers, 25, account.type),
      openingBalance: 25,
      projectAmount,
      fxNote: null,
    });

    expect(rows[0]).toEqual(["Ledger", "Type", "Debit", "Credit", "Running Balance", "Date", "Notes"]);
    expect(rows[1]).toEqual(["Alpha Agent", "Opening Balance", "", "", 25, "20 Aug 2026", ""]);
    expect(rows[2]).toEqual(["Alpha Agent", "Journal", 30, 5, 50, "20 Aug 2026", "Agent sale"]);
    expect(rows[3]).toEqual(["Alpha Agent", "Receipt", "", 20, 30, "21 Aug 2026", "Payment received"]);
  });

  it("adds an FX-rate column and note row when exporting in a converted currency", () => {
    const rows = buildAgentStatementExcelRows({
      account,
      vouchersWithBalance: computeRunningBalances(vouchers, 25, account.type),
      openingBalance: 25,
      projectAmount,
      fxNote: "EUR @ rate 0.92 per USD",
    });

    expect(rows[0]).toEqual(["Ledger", "Type", "Debit", "Credit", "Running Balance", "Date", "Notes", "FX Rate"]);
    expect(rows[1]).toEqual(["", "", "", "", "", "", "", "EUR @ rate 0.92 per USD"]);
  });

  it("keeps converted amounts numeric without changing the selected rate", () => {
    const rows = buildAgentStatementExcelRows({
      account,
      vouchersWithBalance: computeRunningBalances(vouchers, 25, account.type),
      openingBalance: 25,
      projectAmount: (value) => value * 2,
      fxNote: "EUR @ rate 2 per USD",
    });
    expect(rows[2][4]).toBe(50);
    expect(rows[3].slice(2, 5)).toEqual([60, 10, 100]);
  });

  it("serializes converted monetary amounts as numbers, retaining the real currency and FX note", async () => {
    const state = { selectedCurrency: "EUR", baseCurrency: "USD", displayCurrency: "EUR", exchangeRate: 0.92 };
    const currency = resolveUsdDisplayAmount(state, 0).currency;
    const rows = buildAgentStatementExcelRows({
      account,
      vouchersWithBalance: computeRunningBalances(vouchers, 25, account.type),
      openingBalance: 25,
      projectAmount: (value) => resolveUsdDisplayAmount(state, value).amount,
      fxNote: "EUR @ rate 0.92 per USD",
    });
    const wb = await buildAgentStatementWorkbook(account, rows, currency);
    const reopened = new ExcelJS.Workbook();
    await reopened.xlsx.load(await wb.xlsx.writeBuffer());
    const ws = reopened.worksheets[0];
    expect(ws.getCell("H2").value).toBe("EUR @ rate 0.92 per USD");
    expect(ws.getCell("E3").value).toBe(23);
    expect(ws.getCell("E3").numFmt).toContain('"€"');
    expect(ws.getCell("C4").value).toBeCloseTo(27.6);
    expect(ws.getCell("D4").value).toBeCloseTo(4.6);
    expect(ws.getCell("E4").value).toBe(46);
    expect(ws.getCell("E5").value).toBeCloseTo(27.6);
  });

  it("retains the existing USD fallback when a foreign exchange rate is missing", () => {
    const state = { selectedCurrency: "EUR", baseCurrency: "USD", displayCurrency: "EUR", exchangeRate: null };
    expect(resolveUsdDisplayAmount(state, 125.25)).toEqual({ amount: 125.25, currency: "USD" });
  });

  it("falls back to the narration when the description is empty", () => {
    const rows = buildAgentStatementExcelRows({
      account,
      vouchersWithBalance: computeRunningBalances(vouchers, 0, account.type),
      openingBalance: 0,
      projectAmount,
      fxNote: null,
    });
    expect(rows[3][6]).toBe("Payment received");
  });
});
