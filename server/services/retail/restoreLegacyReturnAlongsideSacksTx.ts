// Extracted from ./retailSackPosReturnTx.ts
import type { DbTransaction } from "../../db";
import { MoneyDecimal, lineAmount } from "../../lib/money";
import { loadSackPosSourcesTx } from "./retailSackPosStockTx";
import { setSackInventoryQuantity } from "./retailStockLedger";

/** A historical sale without sack provenance can be restored as untracked stock.
 * Preserve any current tracked pieces; do not create a fictitious sack. */
export async function restoreLegacyReturnAlongsideSacksTx(
  tx: DbTransaction,
  input: {
    companyId: number;
    variantId: number;
    locationId: number;
    quantity: number;
    unitCost: string;
    stock: { quantity: string; averageCost: string; exactValue?: string };
  }
) {
  const sources = await loadSackPosSourcesTx(tx, input.companyId, {
    variantId: input.variantId,
    locationId: input.locationId,
  });
  if (!sources.length) return null;
  // Existing historical fractional quantities are permitted; tracked physical
  // pieces remain untouched. Never reset the average from a negative aggregate.
  const q = new MoneyDecimal(input.stock.quantity),
    average = new MoneyDecimal(input.stock.averageCost);
  if (q.lt(0) || average.lt(0)) throw Error("Resolve negative tracked aggregate inventory before return");
  const value = lineAmount(input.quantity, input.unitCost);
  const after = q.plus(input.quantity);
  const beforeValue = new MoneyDecimal(input.stock.exactValue ?? q.times(average));
  const next = beforeValue.plus(value).div(after).toDecimalPlaces(6);
  if (after.gte("100000000000000") || next.gte("100000000000000"))
    throw Error("Returned inventory exceeds storage precision");
  if (input.stock.exactValue === undefined && after.times(next).minus(beforeValue).minus(value).abs().gte("0.005"))
    throw Error("Untracked return cannot reconcile alongside sack stock");
  await setSackInventoryQuantity(
    tx,
    { companyId: input.companyId, variantId: input.variantId, locationId: input.locationId },
    after.toFixed(6),
    next.toFixed(6),
    value.toFixed(12)
  );
  return after.toFixed(6);
}
