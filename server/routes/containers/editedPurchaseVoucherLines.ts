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
import { isCreditOnlyEntry, isDebitOnlyEntry } from "../../services/containers/containerHelpers";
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

type Side = ReturnType<typeof splitSide>;
const zero = new MoneyDecimal(0);

/** The new amounts of one side: its freight line keeps the freight only, or goes when the freight has no line. */
function planSide(
  side: Side,
  { total, goods, freight }: { total: Decimal; goods: Decimal; freight: Decimal },
  keepsFreight: boolean,
  line: (id: number, amount: Decimal, isFreight: boolean) => EditedPurchaseLine
) {
  const updates = side.main ? [line(side.main.id, keepsFreight ? goods : total, false)] : [];
  if (!side.freightLine) return { updates, deletedIds: [] };
  if (!keepsFreight) return { updates, deletedIds: [side.freightLine.id] };
  return { updates: [...updates, line(side.freightLine.id, freight, true)], deletedIds: [] };
}

function assertBalanced(updates: EditedPurchaseLine[]) {
  const debit = sumMoney(updates.map((line) => line.debit));
  const credit = sumMoney(updates.map((line) => line.credit));
  // A voucher with lines on one side only is left as it was found.
  if (debit.isZero() || credit.isZero()) return;
  if (!debit.equals(credit)) throw refuse();
}

function splitVoucher(lines: PurchaseVoucherLine[], amounts: EditedPurchaseAmounts) {
  const freightAccounts = new Set([...amounts.previousFreightAccountIds, amounts.freightAccountId].filter(Boolean));
  return {
    credits: splitSide(lines.filter(isCreditOnlyEntry), (line) => freightAccounts.has(line.ledgerAccountId)),
    debits: splitSide(lines.filter(isDebitOnlyEntry), (line) => /freight/i.test(line.narration ?? "")),
  };
}

export function planEditedPurchaseVoucher(lines: PurchaseVoucherLine[], amounts: EditedPurchaseAmounts) {
  const { goods, freight, freightPaidBy, freightAccountId } = amounts;
  const { credits, debits } = splitVoucher(lines, amounts);

  // Own-paid freight that has no line here was posted as a voucher of its own.
  const freightElsewhere = freightPaidBy === "own" && !credits.freightLine;
  const total = freightElsewhere ? goods : goods.plus(freight);
  const hasOwnLines = freight.greaterThan(0) && freightPaidBy !== "supplier" && !freightElsewhere;
  const split = { total, goods, freight };

  const debit = planSide(debits, split, hasOwnLines && !!debits.freightLine, (id, amount) => ({
    id,
    debit: amount,
    credit: zero,
  }));
  const keepsCredit = hasOwnLines && !!credits.freightLine && freightAccountId !== null;
  const credit = planSide(credits, split, keepsCredit, (id, amount, isFreight) => ({
    id,
    debit: zero,
    credit: amount,
    ...(isFreight && freightAccountId !== null ? { ledgerAccountId: freightAccountId } : {}),
  }));
  const updates = [...debit.updates, ...credit.updates];
  assertBalanced(updates);
  return { total, updates, deletedIds: [...debit.deletedIds, ...credit.deletedIds] };
}
