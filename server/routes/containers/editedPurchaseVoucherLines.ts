/**
 * How the lines of a posted purchase voucher follow an edit of the order's items.
 *
 * A purchase voucher has one debit (Purchases) and one credit (the supplier or the
 * parent company) unless the freight has lines of its own:
 *   own-paid freight          DR goods + DR freight / CR supplier + CR own account
 *   parent-paid, subsidiary   DR goods + DR freight / CR parent (goods + freight)
 *   parent-paid, own books    DR goods and freight  / CR supplier + CR freight account
 */
import { HttpError } from "../../lib/httpHandlers";
import { MoneyDecimal, sumMoney } from "../../lib/money";
import { isCreditOnlyEntry, isDebitOnlyEntry } from "./containerHelpers";
import type Decimal from "decimal.js";

export interface PurchaseVoucherLine {
  id: number;
  ledgerAccountId: number | null;
  debitAmount: string | null;
  creditAmount: string | null;
  narration: string | null;
}

export interface EditedPurchaseAmounts {
  /** Everything the order costs except the freight. */
  goods: Decimal;
  freight: Decimal;
  freightPaidBy: string;
  /** The accounts the freight could have been credited to before this edit. */
  previousFreightAccountIds: (number | null | undefined)[];
  /** The account the freight is credited to after it; null when the credit to the parent covers it. */
  freightAccountId: number | null;
}

export interface EditedPurchaseLine {
  id: number;
  debit: Decimal;
  credit: Decimal;
  ledgerAccountId?: number;
}

const refuse = () =>
  new HttpError(409, "The purchase voucher has lines this edit cannot update safely. Reverse it and post it again.");

/** The one freight line and the one other line of a side; more than that is not a shape this edit knows. */
function splitSide(lines: PurchaseVoucherLine[], isFreight: (line: PurchaseVoucherLine) => boolean) {
  const freightLines = lines.length > 1 ? lines.filter(isFreight) : [];
  const mainLines = lines.filter((line) => !freightLines.includes(line));
  if (freightLines.length > 1 || mainLines.length > 1) throw refuse();
  return { main: mainLines.at(0), freightLine: freightLines.at(0) };
}

export function planEditedPurchaseVoucher(lines: PurchaseVoucherLine[], amounts: EditedPurchaseAmounts) {
  const { goods, freight, freightPaidBy, freightAccountId } = amounts;
  const zero = new MoneyDecimal(0);
  const grandTotal = goods.plus(freight);
  const freightAccounts = new Set([...amounts.previousFreightAccountIds, freightAccountId].filter(Boolean));

  const credits = splitSide(lines.filter(isCreditOnlyEntry), (line) => freightAccounts.has(line.ledgerAccountId));
  const debits = splitSide(lines.filter(isDebitOnlyEntry), (line) => /freight/i.test(line.narration ?? ""));

  // Own-paid freight that has no line here was posted as a voucher of its own.
  const freightElsewhere = freightPaidBy === "own" && !credits.freightLine;
  const total = freightElsewhere ? goods : grandTotal;
  const hasOwnLines = freight.greaterThan(0) && freightPaidBy !== "supplier" && !freightElsewhere;
  const keepFreightCredit = hasOwnLines && !!credits.freightLine && freightAccountId !== null;
  const keepFreightDebit = hasOwnLines && !!debits.freightLine;

  const updates: EditedPurchaseLine[] = [];
  const deletedIds: number[] = [];
  if (debits.main) updates.push({ id: debits.main.id, debit: keepFreightDebit ? goods : total, credit: zero });
  if (credits.main) updates.push({ id: credits.main.id, debit: zero, credit: keepFreightCredit ? goods : total });
  if (debits.freightLine) {
    if (keepFreightDebit) updates.push({ id: debits.freightLine.id, debit: freight, credit: zero });
    else deletedIds.push(debits.freightLine.id);
  }
  if (credits.freightLine) {
    if (keepFreightCredit && freightAccountId !== null)
      updates.push({ id: credits.freightLine.id, debit: zero, credit: freight, ledgerAccountId: freightAccountId });
    else deletedIds.push(credits.freightLine.id);
  }
  if (debits.main && credits.main) {
    const difference = sumMoney(updates.map((line) => line.debit)).minus(sumMoney(updates.map((line) => line.credit)));
    if (!difference.isZero()) throw refuse();
  }
  return { total, updates, deletedIds };
}
