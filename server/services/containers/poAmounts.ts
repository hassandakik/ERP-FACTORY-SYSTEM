import type Decimal from "decimal.js";
import { toMoney, type MoneyInput } from "../../lib/money";
export type PoAmountFields = {
  itemsTotal?: MoneyInput;
  freight?: MoneyInput;
  surcharge?: MoneyInput;
  fumigation?: MoneyInput;
  documentCharges?: MoneyInput;
  discount?: MoneyInput;
  otherCharges?: MoneyInput;
  freightPaidBy?: string | null;
};

/** calcPoAmounts as exact decimals, for callers that store or compare the totals. */
export function calcPoAmountsExact(po: PoAmountFields): {
  grossTotal: Decimal;
  intercoTotal: Decimal;
  freightPaidBy: string;
  freight: Decimal;
} {
  const freight = toMoney(po.freight);
  const freightPaidBy = po.freightPaidBy ?? "supplier";
  const grossTotal = toMoney(po.itemsTotal)
    .plus(freight)
    .plus(toMoney(po.surcharge))
    .plus(toMoney(po.fumigation))
    .plus(toMoney(po.documentCharges))
    .minus(toMoney(po.discount))
    .plus(toMoney(po.otherCharges));
  // intercoTotal is the supplier's share: excludes freight when it's paid
  // by the subsidiary itself ("own") or by the parent company ("parent").
  const intercoTotal =
    (freightPaidBy === "own" || freightPaidBy === "parent") && freight.gt(0) ? grossTotal.minus(freight) : grossTotal;
  return { grossTotal, intercoTotal, freightPaidBy, freight };
}

/** Differs by more than a tenth of a cent, the tolerance the PO voucher repairs use. */
export const differsByMoreThanTolerance = (a: Decimal, b: Decimal) => a.minus(b).abs().gt("0.001");
