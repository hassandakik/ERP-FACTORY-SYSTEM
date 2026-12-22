import Decimal from "decimal.js";
import type {
  FxRepairAuditLine,
  FxRepairAuditVoucher,
  FxRepairAuditBalance,
  FxRepairAuditResult,
} from "./manualFxCorrectionAudit";

export function money(v: string): Decimal {
  const value = new Decimal(v);
  if (!value.isFinite()) throw new RangeError();
  return value.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

export function signed(line: FxRepairAuditLine): Decimal {
  return money(line.debitUsd).minus(money(line.creditUsd));
}

export function targetKey(line: FxRepairAuditLine): string | null {
  // Customer attribution wins over linked ledger; ledger wins over bank.
  if (line.customerId !== null) return `customer:${line.customerId}`;
  if (line.ledgerId !== null) return `ledger:${line.ledgerId}`;
  if (line.bankId !== null) return `bank:${line.bankId}`;
  return null;
}

export function isFxCounter(line: FxRepairAuditLine): boolean {
  // A known ledger code is required: a descriptive account name is not
  // sufficient identity to authorize a financial correction.
  return line.accountCode === "FX-REVALUATION" || line.accountCode === "FXREVGAI";
}

export function aggregate(
  lines: readonly FxRepairAuditLine[],
  only: (line: FxRepairAuditLine) => boolean
): Map<string, Decimal> {
  const result = new Map<string, Decimal>();
  for (const line of lines) {
    if (!only(line)) continue;
    const key = targetKey(line);
    if (key === null) continue;
    result.set(key, (result.get(key) ?? new Decimal(0)).plus(signed(line)));
  }
  return result;
}

export function sameAdjustments(expected: ReadonlyMap<string, Decimal>, actual: ReadonlyMap<string, Decimal>): boolean {
  if (expected.size !== actual.size) return false;
  return [...expected.entries()].every(([key, value]) => actual.get(key)?.eq(value) === true);
}

export function checkBalances(
  balances: readonly FxRepairAuditBalance[],
  originalByTarget: Map<string, Decimal>,
  blockers: string[],
  base: FxRepairAuditResult
) {
  const byKey = new Map(balances.map((row) => [row.accountKey, row]));
  for (const key of originalByTarget.keys()) {
    const row = byKey.get(key);
    if (!row || row.provisional || row.currentTranslatedUsd === null) {
      blockers.push(`ACCOUNT_VALUATION_UNRESOLVED:${key}`);
      continue;
    }
    if (!money(row.currentTranslatedUsd).eq(money(row.bookClosingUsd))) {
      blockers.push(`CLOSING_TRANSLATION_MISMATCH:${key}`);
    }
    const foreign = Object.fromEntries(
      Object.entries(row.nativeBalancesByCurrency).filter(([currency]) => currency !== "USD")
    );
    if (Object.keys(foreign).length === 0) blockers.push(`FOREIGN_BALANCE_MISSING:${key}`);
    base.untouchedNativeForeignBalances[key] = foreign;
  }
  if (blockers.length) return base;
  return { ...base, status: "verified" as const };
}

export function hasInvalidOffset(
  offset: FxRepairAuditLine[],
  originalLoss: Decimal,
  voucher: FxRepairAuditVoucher,
  baseLines: FxRepairAuditLine[]
) {
  return (
    offset.length !== 1 ||
    signed(offset[0]).toFixed(2) !== originalLoss.toFixed(2) ||
    offset[0].accountType !== "Indirect Expense" ||
    offset[0].currency !== "USD" ||
    offset[0].rateConvention !== "IDENTITY" ||
    voucher.lines.length !== baseLines.length + 1
  );
}

export function classifyOriginal(blockers: string[], base: FxRepairAuditResult) {
  if (blockers.length === 0) base.status = "reclassify_fx_account";
  return { ...base, blockers: [...blockers, "FX_COUNTER_TYPE_NOT_INDIRECT_EXPENSE"] };
}

export function inspectCounterLines(original: FxRepairAuditVoucher, blockers: string[], base: FxRepairAuditResult) {
  const counterLines = original.lines.filter(isFxCounter);
  const counter = counterLines.length === 1 ? counterLines[0] : null;
  if (!counter) blockers.push("ORIGINAL_FX_COUNTER_AMBIGUOUS");
  const cashLines = original.lines.filter((line) => {
    const monetary =
      ["cash", "bank", "loan", "loans", "customer"].includes(line.accountType?.toLowerCase() ?? "") ||
      line.bankId !== null ||
      line.customerId !== null;
    return (
      !isFxCounter(line) &&
      line.currency?.trim().toUpperCase() === "USD" &&
      line.rateConvention === "IDENTITY" &&
      monetary
    );
  });
  const originalByTarget = aggregate(cashLines, () => true);
  const originalLoss = counter ? signed(counter) : new Decimal(0);
  base.originalFxLossUsd = originalLoss.toFixed(2);
  base.matchedAccountAdjustmentsUsd = Object.fromEntries(
    [...originalByTarget.entries()].map(([key, value]) => [key, value.toFixed(2)])
  );
  if (originalByTarget.size === 0 || originalLoss.isZero()) blockers.push("ORIGINAL_FX_MOVEMENTS_MISSING");
  if (
    original.lines.length !== cashLines.length + counterLines.length ||
    ![...originalByTarget.values()]
      .reduce((sum, value) => sum.plus(value), new Decimal(0))
      .plus(originalLoss)
      .isZero()
  )
    blockers.push("ORIGINAL_FX_VOUCHER_NOT_BALANCED");
  return { counter, originalByTarget, originalLoss };
}

export function checkOriginalStatus(original: FxRepairAuditVoucher, blockers: string[]) {
  if (
    original.deleted ||
    original.optional ||
    original.reversalOfVoucherId !== null ||
    original.sourceType !== "manual-journal"
  )
    blockers.push("ORIGINAL_VOUCHER_NOT_POSTED_MANUAL");
}
