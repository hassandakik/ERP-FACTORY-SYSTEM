// Extracted from ./stockReceiptsSyncPurchaseOrderGitTx.ts
import type Decimal from "decimal.js";
import type { DbTransaction } from "../../../db";
import { MoneyDecimal, toMoney } from "../../../lib/money";
import { getOrCreateInventoryControlAccount } from "../inventoryControlAccount";
import { type LinkedJournalLine, systemAccountIdsTx } from "./linkedJournal";
import type { OffloadRow } from "./stockReceiptsSyncPurchaseOrderGitTxTypes";
import { defined } from "@shared/defined";

export const zero = () => new MoneyDecimal(0);

/** A share of `total` (2dp): the whole of it once `through` reaches 1. */
function cumulativeShare(total: Decimal, through: Decimal): Decimal {
  return through.gte(1) ? total : total.times(through).toDecimalPlaces(2);
}

/** The charges dated inside an offload's window, summed per ledger account. */
function chargesByAccount(
  charges: Array<{ ledger_account_id: number; voucher_date: string; amount: string }>,
  window: (chargeDate: string) => boolean
): Map<number, Decimal> {
  const ownCharges = new Map<number, Decimal>();
  for (const charge of charges) {
    if (!window(charge.voucher_date)) continue;
    ownCharges.set(
      charge.ledger_account_id,
      (ownCharges.get(charge.ledger_account_id) ?? zero()).plus(toMoney(charge.amount))
    );
  }
  return ownCharges;
}

/** Each offload's stock-in lines from what it received, its share of transit and its own charges. */
export async function stockInOffloadLinesTx(
  tx: DbTransaction,
  companyId: number,
  offloads: Array<{ offload: OffloadRow; date: string | null }>,
  receivedBy: Map<number, { offload_id: number; value: string; inventory: string }>,
  inTransit: Decimal,
  orderedQuantity: Decimal,
  charges: Array<{ ledger_account_id: number; voucher_date: string; amount: string }>
): Promise<Array<{ offload: OffloadRow; date: string | null; lines: LinkedJournalLine[] }>> {
  const accounts = await systemAccountIdsTx(tx, companyId, ["GOODS_IN_TRANSIT", "PURCHASES", "COGS"]);
  const { id: inventoryAccountId } = await getOrCreateInventoryControlAccount(tx, companyId);
  const signed = (ledgerAccountId: number, amount: Decimal, narration: string): LinkedJournalLine => ({
    ledgerAccountId,
    debit: amount.isNegative() ? zero() : amount,
    credit: amount.isNegative() ? amount.negated() : zero(),
    narration,
  });
  const result: Array<{ offload: OffloadRow; date: string | null; lines: LinkedJournalLine[] }> = [];
  let cumulativeQuantity: Decimal = zero();
  let transitThrough: Decimal = zero();
  let previousDate: string | null = null;
  offloads.forEach(({ offload, date }, index) => {
    const last = index === offloads.length - 1;
    const row = receivedBy.get(offload.id);
    const value = toMoney(row?.value ?? 0).toDecimalPlaces(2);
    // What the sub-ledger received, and the landed value it did not (COGS).
    const inventoryValue = toMoney(row?.inventory ?? 0).toDecimalPlaces(2);
    const cogsValue = value.minus(inventoryValue);

    cumulativeQuantity = cumulativeQuantity.plus(toMoney(offload.total_bales));
    const through = orderedQuantity.gt(0)
      ? cumulativeQuantity.dividedBy(orderedQuantity)
      : new MoneyDecimal(last ? 1 : 0);
    const transitNow = cumulativeShare(inTransit, through);
    const transit = transitNow.minus(transitThrough);
    transitThrough = transitNow;

    const window = (chargeDate: string) =>
      (previousDate === null || chargeDate > previousDate) && (last || date === null || chargeDate <= date);
    const ownCharges = chargesByAccount(charges, window);
    previousDate = date ?? previousDate;
    const chargeTotal = [...ownCharges.values()].reduce((sum, amount) => sum.plus(amount), zero());
    const residual = value.minus(transit).minus(chargeTotal);
    if (!value.gt(0)) {
      result.push({ offload, date, lines: [] });
      return;
    }
    result.push({
      offload,
      date,
      lines: [
        signed(inventoryAccountId, inventoryValue, "Stock received at landed cost"),
        signed(
          defined(accounts.get("COGS"), "COGS system account"),
          cogsValue,
          "Landed cost of stock already sold (shortage settled, charge re-priced)"
        ),
        signed(
          defined(accounts.get("GOODS_IN_TRANSIT"), "GOODS_IN_TRANSIT system account"),
          transit.negated(),
          "Goods in transit received"
        ),
        ...[...ownCharges.entries()].map(([ledgerAccountId, amount]) =>
          signed(ledgerAccountId, amount.negated(), "Offload charge capitalised into stock")
        ),
        signed(
          defined(accounts.get("PURCHASES"), "PURCHASES system account"),
          residual.negated(),
          "Difference between purchase cost and landed stock value"
        ),
      ],
    });
  });
  return result;
}
