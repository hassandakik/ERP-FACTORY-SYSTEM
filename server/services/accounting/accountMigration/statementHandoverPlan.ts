/**
 * Pure planning for the audited statement handover (migration 0053).
 *
 * An account whose history includes protected cutover vouchers cannot move by
 * rewriting entries. Instead, for every original voucher V that carries lines
 * on the original account A (or on its linked customer C):
 *
 *   destination  mirror   : each line copied onto the successor A' (and C'),
 *                           same date, currency, native amounts, rate and
 *                           narration, balanced line-by-line on the
 *                           destination clearing account;
 *   source       reversal : each line reversed on A (and C), same date and
 *                           currency, balanced on the source clearing account.
 *
 * V and its entries are never touched. A nets to zero in its company on every
 * date, A' carries the identical running balance, and the two clearing legs
 * carry equal and opposite amounts on the same date in the same currency, so a
 * consolidated figure is unchanged on every date.
 */
import { createHash } from "crypto";
import type { VoucherEntryInsertFields } from "../account/accountingTypes";
import { MoneyDecimal, toMoney } from "../../../lib/money";
import { AccountMigrationConflict } from "./accountMigrationConflict";

export type HandoverSourceLine = {
  id: number;
  voucherId: number;
  ledgerAccountId: number | null;
  customerId: number | null;
  bankAccountId: number | null;
  supplierId: number | null;
  employeeId: number | null;
  fixedAssetId: number | null;
  factorySupplierId: number | null;
  debitAmount: string | null;
  creditAmount: string | null;
  narration: string | null;
  transactionCurrency: string | null;
  transactionDebitAmount: string | null;
  transactionCreditAmount: string | null;
  baseDebitAmount: string | null;
  baseCreditAmount: string | null;
  historicalExchangeRate: string | null;
  rateConvention: string | null;
};

export type HandoverTargets = {
  originalAccountId: number;
  originalCustomerId: number | null;
  successorAccountId: number;
  successorCustomerId: number | null;
};

const zero = (value: string | null | undefined) => toMoney(value ?? "0").isZero();
const text = (value: string | null | undefined) => toMoney(value ?? "0").toFixed();

/** The line belongs to the handed-over account (ledger A, or customer C with no other target). */
export function assertHandoverLine(line: HandoverSourceLine, targets: HandoverTargets): void {
  const others = [line.bankAccountId, line.supplierId, line.employeeId, line.fixedAssetId, line.factorySupplierId];
  const onLedger = line.ledgerAccountId === targets.originalAccountId;
  const onCustomerOnly =
    line.ledgerAccountId === null &&
    targets.originalCustomerId !== null &&
    line.customerId === targets.originalCustomerId;
  const customerOk = line.customerId === null || line.customerId === targets.originalCustomerId;
  if (!(onLedger || onCustomerOnly) || !customerOk || others.some((id) => id !== null)) {
    throw new AccountMigrationConflict(
      `Entry #${line.id} carries a target this handover cannot copy exactly; review it first.`
    );
  }
  if (zero(line.debitAmount) === zero(line.creditAmount)) {
    throw new AccountMigrationConflict(`Entry #${line.id} must carry exactly one of debit or credit.`);
  }
}

/** Currency fields of a line, defaulting legacy USD rows to an identity rate. */
function currencyOf(line: HandoverSourceLine) {
  const currency = (line.transactionCurrency || "USD").toUpperCase();
  const baseDebit = line.baseDebitAmount ?? line.debitAmount ?? "0";
  const baseCredit = line.baseCreditAmount ?? line.creditAmount ?? "0";
  if (
    !toMoney(baseDebit).eq(toMoney(line.debitAmount ?? "0")) ||
    !toMoney(baseCredit).eq(toMoney(line.creditAmount ?? "0"))
  ) {
    throw new AccountMigrationConflict(
      `Entry #${line.id} has base amounts that differ from its posted amounts; review it first.`
    );
  }
  const identity = currency === "USD" && line.transactionDebitAmount === null && line.transactionCreditAmount === null;
  return {
    transactionCurrency: currency,
    transactionDebitAmount: identity ? text(baseDebit) : text(line.transactionDebitAmount),
    transactionCreditAmount: identity ? text(baseCredit) : text(line.transactionCreditAmount),
    baseDebitAmount: text(baseDebit),
    baseCreditAmount: text(baseCredit),
    historicalExchangeRate: line.historicalExchangeRate ?? (currency === "USD" ? "1.0000000000" : null),
    rateConvention: line.rateConvention ?? (currency === "USD" ? "IDENTITY" : null),
  };
}

type Side = { debit: boolean };
function entry(
  line: HandoverSourceLine,
  side: Side,
  target: Partial<VoucherEntryInsertFields>,
  narration: string | null
): VoucherEntryInsertFields {
  const c = currencyOf(line);
  const swap = side.debit === zero(line.debitAmount);
  return {
    ...target,
    debitAmount: text(swap ? line.creditAmount : line.debitAmount),
    creditAmount: text(swap ? line.debitAmount : line.creditAmount),
    narration,
    transactionCurrency: c.transactionCurrency,
    transactionDebitAmount: swap ? c.transactionCreditAmount : c.transactionDebitAmount,
    transactionCreditAmount: swap ? c.transactionDebitAmount : c.transactionCreditAmount,
    baseDebitAmount: swap ? c.baseCreditAmount : c.baseDebitAmount,
    baseCreditAmount: swap ? c.baseDebitAmount : c.baseCreditAmount,
    historicalExchangeRate: c.historicalExchangeRate,
    rateConvention: c.rateConvention,
  };
}

const isDebit = (line: HandoverSourceLine): Side => ({ debit: !zero(line.debitAmount) });
const opposite = (line: HandoverSourceLine): Side => ({ debit: zero(line.debitAmount) });

/** Destination lines for one original voucher: the copies, then their clearing legs. */
export function mirrorEntries(
  lines: readonly HandoverSourceLine[],
  targets: HandoverTargets,
  clearingAccountId: number
) {
  const copies = lines.map((line) =>
    entry(
      line,
      isDebit(line),
      {
        ledgerAccountId: line.ledgerAccountId === null ? null : targets.successorAccountId,
        customerId: line.customerId === null ? null : targets.successorCustomerId,
      },
      line.narration
    )
  );
  const clearing = lines.map((line) =>
    entry(
      line,
      opposite(line),
      { ledgerAccountId: clearingAccountId },
      `Statement handover clearing${line.narration ? `: ${line.narration}` : ""}`
    )
  );
  return [...copies, ...clearing];
}

/** Source lines for one original voucher: the reversals, then their clearing legs. */
export function reversalEntries(
  lines: readonly HandoverSourceLine[],
  clearingAccountId: number,
  destinationName: string
) {
  const reversals = lines.map((line) =>
    entry(
      line,
      opposite(line),
      { ledgerAccountId: line.ledgerAccountId, customerId: line.customerId },
      `Handed over to ${destinationName}${line.narration ? `: ${line.narration}` : ""}`
    )
  );
  const clearing = lines.map((line) =>
    entry(
      line,
      isDebit(line),
      { ledgerAccountId: clearingAccountId },
      `Statement handover clearing${line.narration ? `: ${line.narration}` : ""}`
    )
  );
  return [...reversals, ...clearing];
}

/** Signed native and base totals per transaction currency (debit positive). */
export function currencyTotals(
  entries: readonly Pick<
    HandoverSourceLine,
    | "debitAmount"
    | "creditAmount"
    | "transactionCurrency"
    | "transactionDebitAmount"
    | "transactionCreditAmount"
    | "baseDebitAmount"
    | "baseCreditAmount"
  >[]
) {
  const totals = new Map<
    string,
    { native: ReturnType<typeof toMoney>; base: ReturnType<typeof toMoney>; lines: number }
  >();
  for (const line of entries) {
    const currency = (line.transactionCurrency || "USD").toUpperCase();
    const identity = line.transactionDebitAmount == null && line.transactionCreditAmount == null;
    const native = identity
      ? toMoney(line.debitAmount ?? "0").minus(toMoney(line.creditAmount ?? "0"))
      : toMoney(line.transactionDebitAmount ?? "0").minus(toMoney(line.transactionCreditAmount ?? "0"));
    const base = toMoney(line.debitAmount ?? "0").minus(toMoney(line.creditAmount ?? "0"));
    const row = totals.get(currency) ?? { native: new MoneyDecimal(0), base: new MoneyDecimal(0), lines: 0 };
    totals.set(currency, { native: row.native.plus(native), base: row.base.plus(base), lines: row.lines + 1 });
  }
  return Object.fromEntries(
    [...totals.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([currency, row]) => [
        currency,
        { native: row.native.toFixed(2), base: row.base.toFixed(2), lines: row.lines },
      ])
  ) as Record<string, { native: string; base: string; lines: number }>;
}

/** Entries of the master opening carry: copy onto A'/C', reverse on A/C, each against clearing. */
export function openingEntries(
  signedOpening: string,
  targets: HandoverTargets,
  clearing: { source: number; destination: number },
  label: string,
  destinationName: string
) {
  const amount = toMoney(signedOpening);
  if (amount.isZero()) return null;
  const line: HandoverSourceLine = {
    id: 0,
    voucherId: 0,
    ledgerAccountId: targets.originalAccountId,
    customerId: targets.originalCustomerId,
    bankAccountId: null,
    supplierId: null,
    employeeId: null,
    fixedAssetId: null,
    factorySupplierId: null,
    debitAmount: amount.isNegative() ? "0" : amount.toFixed(2),
    creditAmount: amount.isNegative() ? amount.negated().toFixed(2) : "0",
    narration: label,
    transactionCurrency: "USD",
    transactionDebitAmount: null,
    transactionCreditAmount: null,
    baseDebitAmount: null,
    baseCreditAmount: null,
    historicalExchangeRate: null,
    rateConvention: null,
  };
  return {
    mirror: mirrorEntries([line], targets, clearing.destination),
    reversal: reversalEntries([line], clearing.source, destinationName),
  };
}

/** Stable SHA-256 of a JSON value with sorted keys. */
export function handoverDigest(value: unknown): string {
  const canonical = (input: unknown): unknown =>
    Array.isArray(input)
      ? input.map(canonical)
      : input && typeof input === "object" && !(input instanceof Date)
        ? Object.fromEntries(
            Object.keys(input as object)
              .sort()
              .map((key) => [key, canonical((input as Record<string, unknown>)[key])])
          )
        : input instanceof Date
          ? input.toISOString()
          : input;
  return createHash("sha256")
    .update(JSON.stringify(canonical(value)))
    .digest("hex");
}
