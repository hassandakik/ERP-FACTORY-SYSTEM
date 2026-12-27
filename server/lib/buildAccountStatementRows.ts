// Extracted from ./accountStatementPdfGenerator.ts
import type Decimal from "decimal.js";
import { toMoney } from "./money";
import { presentAccountMigrationStatementRow } from "./accountMigrationStatementNarration";
import { accountStatementPdfGeneratorStep } from "./accountStatementPdfGeneratorStep";

export interface StatementPdfOptions {
  accountType: string;
  accountId: number;
  companyId: number;
  startDate?: string;
  endDate?: string;
  lang?: string;
  /** Who asked for the file, for their date format; leave out for an automatic send. */
  userId?: string;
}

export async function buildAccountStatementRows(opts: StatementPdfOptions) {
  const asp1 = await accountStatementPdfGeneratorStep({ opts });
  const {
    rawEntries,
    historicalMemo,
    startDate,
    openingBalanceExact,
    isSupplier,
    companyId,
    endDate,
    isRTL,
    accountName,
    openingBalance,
    t,
  } = asp1;
  // ── 3. Group entries by voucherId ──
  const voucherMap = new Map<
    number,
    {
      voucherId: number;
      voucherNumber: string;
      voucherType: string;
      voucherDate: string;
      description: string;
      narration: string;
      totalDebit: Decimal;
      totalCredit: Decimal;
    }
  >();
  for (const rawEntry of rawEntries) {
    const e = presentAccountMigrationStatementRow(rawEntry);
    const vid = Number(e.voucherId);
    const d = toMoney(e.debitAmount);
    const c = toMoney(e.creditAmount);
    const existing = voucherMap.get(vid);
    if (existing) {
      existing.totalDebit = existing.totalDebit.plus(d);
      existing.totalCredit = existing.totalCredit.plus(c);
      if (!existing.narration && e.narration) existing.narration = e.narration;
    } else {
      const buildSetInput = () => ({
        voucherId: vid,
        voucherNumber: e.voucherNumber ?? "",
        voucherType: e.voucherType ?? "",
        voucherDate: e.voucherDate ?? "",
        description: e.voucherDescription ?? "",
        narration: e.voucherDescription || e.narration || "",
        totalDebit: d,
        totalCredit: c,
      });
      voucherMap.set(vid, buildSetInput());
    }
  }
  // Only USD-valued memo entries can contribute to the combined USD balance.
  // Negative IDs identify display-only rows and cannot be opened as vouchers.
  for (const [index, memo] of historicalMemo.entries()) {
    const matchesStartDate = () => (startDate && memo.date < startDate) || memo.amount === null;
    if (matchesStartDate()) continue;
    const effect = toMoney(memo.amount);
    const id = -1000000 - index;
    voucherMap.set(id, {
      voucherId: id,
      voucherNumber: memo.reference ?? "",
      voucherType: "Historical Factory Invoice",
      voucherDate: memo.date,
      description: memo.label,
      narration: memo.label,
      totalDebit: effect.isPositive() ? effect : toMoney(0),
      totalCredit: effect.isNegative() ? effect.abs() : toMoney(0),
    });
  }
  const rows = Array.from(voucherMap.values()).sort((a, b) => {
    const dc = new Date(a.voucherDate).getTime() - new Date(b.voucherDate).getTime();
    return dc !== 0 ? dc : a.voucherNumber.localeCompare(b.voucherNumber);
  });
  // ── 4. Running balance ──
  let running: Decimal = openingBalanceExact;
  const rowsWithBalance = rows.map((r) => {
    running = isSupplier
      ? running.plus(r.totalCredit).minus(r.totalDebit)
      : running.plus(r.totalDebit).minus(r.totalCredit);
    return {
      ...r,
      totalDebit: r.totalDebit.toNumber(),
      totalCredit: r.totalCredit.toNumber(),
      runningBalance: running.toNumber(),
    };
  });
  return { startDate, isSupplier, companyId, endDate, isRTL, accountName, openingBalance, t, rows, rowsWithBalance };
}
