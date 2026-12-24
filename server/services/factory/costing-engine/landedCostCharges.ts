import Decimal from "decimal.js";
import { factoryCostDecimal } from "./factoryCostingEngine";
import { parseMoneyInput } from "../../../lib/money";

/** A stored FX rate as an exact Decimal, or null when it is missing, malformed or not positive. */
export function positiveFx(value: string | null | undefined): Decimal | null {
  const fx = parseMoneyInput(value ?? "");
  return fx && fx.gt(0) ? new Decimal(fx) : null;
}

/** The four fields the helper actually reads from any charge/commission-like row. */
export type ChargeMoneyFields = {
  amount?: string | null;
  currencyCode?: string | null;
  fxRateToUsd?: string | null;
  fxRateConfirmed?: boolean | null;
  /** Set on a charge that was undone; it no longer counts. */
  deletedAt?: Date | string | null;
};

import type { LandedCostContainer } from "./containerLandedCost";
export function chargeRate(
  currency: string,
  amount: Decimal,
  fields: ChargeMoneyFields,
  containerCcy: string,
  dFxRate: Decimal
) {
  const rawFx = positiveFx(fields.fxRateToUsd);
  if (currency === "USD") return new Decimal(1);
  if (rawFx && fields.fxRateConfirmed) return rawFx;
  if (currency === containerCcy) return dFxRate;
  return amount.gt(0) ? null : dFxRate;
}
export function sumCharges(rows: ChargeMoneyFields[], containerCcy: string, dFxRate: Decimal, label: string) {
  let local = new Decimal(0),
    usd = new Decimal(0),
    unresolved = false;
  for (const row of rows.filter((charge) => !charge.deletedAt)) {
    const amount = factoryCostDecimal(row.amount || "0", label);
    const currency = row.currencyCode || containerCcy;
    const rate = chargeRate(currency, amount, row, containerCcy, dFxRate);
    if (!rate) {
      unresolved = true;
      continue;
    }
    const converted = currency === "USD" ? amount : amount.times(rate);
    local = local.plus(currency === containerCcy || !dFxRate.gt(0) ? amount : converted.div(dFxRate));
    usd = usd.plus(converted);
  }
  return { local, usd, unresolved };
}
export function legacyCharges(container: LandedCostContainer, containerCcy: string, dFxRate: Decimal) {
  let ocInContainerCcy: Decimal;
  let ocUsd: Decimal;
  let ocFxUnresolved = false;
  const amount = factoryCostDecimal(container.otherCharges || "0", "container.otherCharges");
  const currency = container.otherChargesCurrencyCode || containerCcy;
  if (currency === "USD") {
    ocUsd = amount;
    ocInContainerCcy = containerCcy === "USD" ? amount : amount.div(dFxRate);
  } else if (currency === containerCcy) {
    ocInContainerCcy = amount;
    ocUsd = amount.times(dFxRate);
  } else if (amount.gt(0)) {
    ocFxUnresolved = true;
    ocUsd = new Decimal(0);
    ocInContainerCcy = new Decimal(0);
  } else {
    ocUsd = new Decimal(0);
    ocInContainerCcy = new Decimal(0);
  }
  return { local: ocInContainerCcy, usd: ocUsd, unresolved: ocFxUnresolved };
}
