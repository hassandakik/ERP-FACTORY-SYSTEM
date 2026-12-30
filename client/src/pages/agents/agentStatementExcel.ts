import { allSheets } from "@shared/universal-excel/sheetLayouts";
import { optionalSpecializedExcelAppearance } from "@/lib/excelAppearanceClient";
import { formatDate } from "@/lib/format";
import { styleUniversalFinancialWorkbook } from "@shared/universal-excel/financialWorkbookStyle";
/**
 * Agent statement Excel export.
 *
 * Builds the statement rows (pure) and writes the workbook exactly as the
 * original inline handler in pages/Agents.tsx did — including the FX-rate
 * note row, the opening-balance row, and the column widths.
 */
import { excelNumberFormat } from "@shared/universal-excel/numberFormats";
import { resolveUsdDisplayAmount, type CurrencyDisplayState } from "@/contexts/currencyDisplayFormatting";
import type { Account, GroupedVoucher } from "./agentStatementMath";
import { formatNumber } from "@/lib/format/numbers";
import { agentsText } from "@/i18n/catalog/agents";

export interface AgentStatementExcelContext {
  account: Account;
  vouchersWithBalance: GroupedVoucher[];
  openingBalance: number;
  projectAmount: (value: number) => number;
  /** "USD @ rate 1.2345 per USD" style note, or null when not exporting in FX. */
  fxNote: string | null;
}

export type AgentStatementExcelCell = string | number;

export function buildAgentStatementExcelRows(ctx: AgentStatementExcelContext): AgentStatementExcelCell[][] {
  const { account, vouchersWithBalance, openingBalance, projectAmount, fxNote } = ctx;
  const numericAmount = (value: number) => {
    const projected = projectAmount(value);
    if (!Number.isFinite(projected)) throw new Error("Invalid agent statement amount");
    return projected;
  };

  // Build header row — include FX rate when exporting in a converted currency.
  const rows: AgentStatementExcelCell[][] = [
    [
      agentsText("agents.ledger"),
      agentsText("agents.type"),
      agentsText("agents.debit"),
      agentsText("agents.credit"),
      agentsText("agents.runningBalance"),
      agentsText("agents.date"),
      agentsText("agents.notes"),
      ...(fxNote ? [agentsText("agents.fxRate")] : []),
    ],
  ];
  if (fxNote) rows.push(["", "", "", "", "", "", "", fxNote]);
  const firstDate = vouchersWithBalance[0]?.voucherDate.split("T")[0] ?? "";
  const openingDateFmt = firstDate ? formatDate(firstDate) : "";
  rows.push([
    account.name,
    agentsText("agents.openingBalance"),
    "",
    "",
    numericAmount(openingBalance),
    openingDateFmt,
    "",
  ]);
  for (const v of vouchersWithBalance) {
    const dateFmt = formatDate(v.voucherDate.split("T")[0] + "T00:00:00");
    const note = v.voucherDescription?.trim() || v.narration?.trim() || "";
    rows.push([
      account.name,
      v.voucherType,
      v.totalDebit > 0 ? numericAmount(v.totalDebit) : "",
      v.totalCredit > 0 ? numericAmount(v.totalCredit) : "",
      numericAmount(v.runningBalance ?? 0),
      dateFmt,
      note,
    ]);
  }
  return rows;
}

export async function buildAgentStatementWorkbook(
  account: Account,
  rows: AgentStatementExcelCell[][],
  currencyCode: string
) {
  const { utils } = await import("@/lib/excelHelper");
  const wb = utils.book_new();
  utils.book_append_sheet(
    wb,
    {
      ...utils.aoa_to_sheet(rows),
      "!cols": [{ wch: 25 }, { wch: 14 }, { wch: 15 }, { wch: 15 }, { wch: 18 }, { wch: 14 }, { wch: 30 }],
    },
    account.name.substring(0, 31).replace(/[\\/*?[\]:]/g, "_")
  );
  const worksheet = wb.worksheets[0];
  const moneyFmt = excelNumberFormat("money", { currencyCode });
  for (const column of [3, 4, 5]) worksheet.getColumn(column).numFmt = moneyFmt;
  styleUniversalFinancialWorkbook(wb, allSheets(wb, { headerRow: 1 }), await optionalSpecializedExcelAppearance());
  return wb;
}

export async function exportAgentStatementExcel(
  account: Account,
  rows: AgentStatementExcelCell[][],
  currencyCode: string
): Promise<void> {
  const { writeFile } = await import("@/lib/excelHelper");
  const wb = await buildAgentStatementWorkbook(account, rows, currencyCode);
  await writeFile(wb, `Agent_Statement_${account.name.replace(/[\\/*?[\]:]/g, "_").substring(0, 40)}.xlsx`);
}

interface AgentExportWallet {
  state: { eur: string; usd: string };
  currentUsd: string | null;
}

function agentFxNote(
  state: CurrencyDisplayState & { isMultiCurrency: boolean },
  wallet?: AgentExportWallet
): string | null {
  if (wallet) {
    return agentsText("agents.agentNativeBalanceEur", {
      eur: wallet.state.eur,
      usd: wallet.state.usd,
      currentUsd: wallet.currentUsd ?? agentsText("agents.rateMissing"),
    });
  }
  const { selectedCurrency, baseCurrency, displayCurrency, exchangeRate, isMultiCurrency } = state;
  return isMultiCurrency && displayCurrency && exchangeRate
    ? agentsText("agents.displayedIn1", {
        selectedCurrency,
        baseCurrency,
        exchangeRate: formatNumber(exchangeRate, { maximumFractionDigits: 6 }),
        displayCurrency,
      })
    : null;
}

export async function exportProjectedAgentStatement(
  context: Omit<AgentStatementExcelContext, "projectAmount" | "fxNote"> & { wallet?: AgentExportWallet },
  state: CurrencyDisplayState & { isMultiCurrency: boolean }
): Promise<void> {
  const rows = buildAgentStatementExcelRows({
    ...context,
    fxNote: agentFxNote(state, context.wallet),
    projectAmount: (value) => resolveUsdDisplayAmount(state, value).amount,
  });
  await exportAgentStatementExcel(context.account, rows, resolveUsdDisplayAmount(state, 0).currency);
}
