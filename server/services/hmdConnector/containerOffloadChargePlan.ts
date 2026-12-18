import { requirePresent } from "../../lib/requirePresent";
import { and, eq, inArray, isNull } from "drizzle-orm";

import type { DbTransaction } from "../../db";
import { toMoney } from "../../lib/money";
import type { prepareContainerOffloadLifecycle } from "../containers/offload-lifecycle/prepareContainerOffloadLifecycle";
import { ledgerAccounts } from "@shared/schema";
import type { OffloadRequest } from "./containerOffloadBindingSupport";

export type OffloadJournalEffect = {
  voucherKey: string;
  accountId: number;
  side: "debit" | "credit";
  amount: string;
};

const FUNDING_ACCOUNT_TYPES = new Set([
  "Asset",
  "Current Asset",
  "Cash",
  "Bank",
  "Liability",
  "Current Liability",
  "Equity",
]);

type PreparedOffload = Awaited<ReturnType<typeof prepareContainerOffloadLifecycle>>;

function positive(value: string): boolean {
  return toMoney(value).greaterThan(0);
}

function pair(
  voucherKey: string,
  debitAccountId: number,
  creditAccountId: number,
  amount: string
): OffloadJournalEffect[] {
  return [
    { voucherKey, accountId: debitAccountId, side: "debit", amount },
    { voucherKey, accountId: creditAccountId, side: "credit", amount },
  ];
}

/**
 * Reproduce the canonical receipt allocation without writing. This must stay
 * byte-for-byte equivalent to recordContainerOffloadTx's line rounding.
 */
export function plannedLandedValues(prepared: PreparedOffload): Map<number, string> {
  const values = new Map<number, string>();
  for (let index = 0; index < prepared.entries.length; index += 1) {
    const [stockItemId, item] = prepared.entries[index];
    let value = item.weightedRateSum.plus(item.totalQuantity.times(prepared.additionalCostPerBale)).toDecimalPlaces(2);
    if (index === prepared.entries.length - 1 && !prepared.roundingDifference.isZero()) {
      value = value.plus(prepared.roundingDifference);
    }
    values.set(stockItemId, value.toFixed(2));
  }
  return values;
}

/**
 * Build the exact charge-voucher image the ERP lifecycle will post. All
 * automatic accounts must already exist so approval can name their immutable
 * IDs; the connector never approves implicit ledger-account creation.
 */
export async function planContainerOffloadChargeJournals(
  tx: DbTransaction,
  prepared: PreparedOffload,
  request: OffloadRequest
): Promise<OffloadJournalEffect[] | null> {
  const needsCharges =
    positive(request.duties) ||
    positive(request.transportFees) ||
    positive(request.officeCharges) ||
    positive(request.transferCharges) ||
    request.additionalCharges.length > 0;
  const requiredCodes = new Set(["IMPORT_CHARGES"]);
  if (positive(request.duties)) requiredCodes.add("DUTIES");
  if (positive(request.transportFees)) requiredCodes.add("TRANSPORT");
  if (positive(request.transferCharges)) {
    requiredCodes.add("TRANSFER_CHARGES");
    requiredCodes.add("TRANSFER_PAYABLE");
  }
  if (request.additionalCharges.length) requiredCodes.add("ADDITIONAL_CHARGES");

  const suppliedIds = [
    request.dutiesAccountId,
    request.transportAccountId,
    request.officeChargesAccountId,
    request.officeCashAccountId,
    ...request.additionalCharges.map((charge) => charge.accountId),
  ].filter((id): id is number => id !== undefined);
  const rows = await tx
    .select({
      id: ledgerAccounts.id,
      code: ledgerAccounts.code,
      accountType: ledgerAccounts.accountType,
      active: ledgerAccounts.active,
    })
    .from(ledgerAccounts)
    .where(
      and(
        eq(ledgerAccounts.companyId, prepared.container.companyId),
        inArray(ledgerAccounts.id, suppliedIds.length ? suppliedIds : [-1]),
        isNull(ledgerAccounts.deletedAt)
      )
    );
  const coded = await tx
    .select({
      id: ledgerAccounts.id,
      code: ledgerAccounts.code,
      accountType: ledgerAccounts.accountType,
      active: ledgerAccounts.active,
    })
    .from(ledgerAccounts)
    .where(
      and(
        eq(ledgerAccounts.companyId, prepared.container.companyId),
        inArray(ledgerAccounts.code, [...requiredCodes]),
        isNull(ledgerAccounts.deletedAt)
      )
    );
  const byId = new Map(rows.map((row) => [row.id, row]));
  const byCode = new Map(coded.map((row) => [row.code, row]));
  if ([...requiredCodes].some((code) => !byCode.get(code)?.active)) return null;
  if (suppliedIds.some((id) => !byId.get(id)?.active)) return null;
  if (needsCharges && byCode.get("IMPORT_CHARGES")?.accountType !== "Direct Expense") return null;

  const containerKey = `${prepared.container.containerNumber}-${prepared.container.id}`;
  const journals: OffloadJournalEffect[] = [];
  if (positive(request.duties)) {
    const expense = byCode.get("DUTIES");
    const funding = byId.get(requirePresent(request.dutiesAccountId));
    if (
      !expense ||
      expense.accountType !== "Direct Expense" ||
      !funding ||
      !FUNDING_ACCOUNT_TYPES.has(funding.accountType)
    ) {
      return null;
    }
    journals.push(...pair(`DUTY-${containerKey}`, expense.id, funding.id, toMoney(request.duties).toFixed(2)));
  }
  if (positive(request.transportFees)) {
    const expense = byCode.get("TRANSPORT");
    const funding = byId.get(requirePresent(request.transportAccountId));
    if (
      !expense ||
      expense.accountType !== "Direct Expense" ||
      !funding ||
      !FUNDING_ACCOUNT_TYPES.has(funding.accountType)
    ) {
      return null;
    }
    journals.push(...pair(`TRANS-${containerKey}`, expense.id, funding.id, toMoney(request.transportFees).toFixed(2)));
  }
  if (positive(request.officeCharges)) {
    const asset = byId.get(requirePresent(request.officeChargesAccountId));
    const cash = byId.get(requirePresent(request.officeCashAccountId));
    if (
      !asset ||
      !cash ||
      !FUNDING_ACCOUNT_TYPES.has(asset.accountType) ||
      !FUNDING_ACCOUNT_TYPES.has(cash.accountType)
    ) {
      return null;
    }
    journals.push(...pair(`OFFICE-${containerKey}`, asset.id, cash.id, toMoney(request.officeCharges).toFixed(2)));
  }
  if (positive(request.transferCharges)) {
    const expense = byCode.get("TRANSFER_CHARGES");
    const payable = byCode.get("TRANSFER_PAYABLE");
    if (
      !expense ||
      expense.accountType !== "Direct Expense" ||
      !payable ||
      !FUNDING_ACCOUNT_TYPES.has(payable.accountType)
    ) {
      return null;
    }
    journals.push(...pair(`XFER-${containerKey}`, expense.id, payable.id, toMoney(request.transferCharges).toFixed(2)));
  }
  const additionalExpense = byCode.get("ADDITIONAL_CHARGES");
  for (const [index, charge] of request.additionalCharges.entries()) {
    const funding = byId.get(charge.accountId);
    if (
      !additionalExpense ||
      additionalExpense.accountType !== "Direct Expense" ||
      !funding ||
      !FUNDING_ACCOUNT_TYPES.has(funding.accountType)
    ) {
      return null;
    }
    journals.push(
      ...pair(`CHG-${containerKey}-${index}`, additionalExpense.id, funding.id, toMoney(charge.amount).toFixed(2))
    );
  }
  return journals;
}
