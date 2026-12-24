import { factoryContainerCommissions } from "@shared/schema";

import { getErrorMessage } from "../../../lib/httpHandlers";
import { lineAmount, parseMoneyInput, toMoney } from "../../../lib/money";
import { db } from "../../../db";
import { FactoryFxRateRequiredError, factoryDocumentRate } from "../factoryDocumentFxRate";
import type { OffloadCostingContext } from "./offloadCostingTypes";

export async function offloadCommission(ctx: OffloadCostingContext) {
  const { companyId, containerId, currencyCode, fxRate, commission, declaredKg } = ctx;
  let commTotalVal = 0;
  let commCurrencyForUsd = currencyCode;
  let commFxRateForUsd = fxRate;
  let commInsertValues: typeof factoryContainerCommissions.$inferInsert | null = null;
  if (commission && commission.personName && commission.commissionRate) {
    const commType = commission.commissionType || "PER_KG";
    const commRate = toMoney(commission.commissionRate).toNumber();
    // Commission PER_KG is computed on the full declared weight — agreed for the
    // whole container, not just the portion received so far.
    commTotalVal = commType === "PER_KG" ? lineAmount(commRate, declaredKg).toNumber() : commRate;
    const commCurrency = (commission.currencyCode || currencyCode).toUpperCase();
    commCurrencyForUsd = commCurrency;

    const rate = await commissionRate(ctx, commCurrency);
    if (!rate.ok) return rate;
    const resolvedCommFxRate = rate.resolvedCommFxRate;
    commFxRateForUsd = resolvedCommFxRate;
    const commTotalUsd =
      commCurrency === "USD" ? commTotalVal : lineAmount(commTotalVal, resolvedCommFxRate).toNumber();
    commInsertValues = {
      companyId,
      containerId,
      personName: commission.personName,
      commissionType: commType,
      commissionRate: String(commRate),
      commissionTotal: String(commTotalVal),
      currencyCode: commCurrency,
      fxRateToUsd: String(resolvedCommFxRate),
      fxRateConfirmed: true,
      commissionTotalUsd: String(commTotalUsd),
      ledgerAccountId: commission.ledgerAccountId ? parseInt(commission.ledgerAccountId) : null,
    };
  }

  return { ok: true as const, commTotalVal, commCurrencyForUsd, commFxRateForUsd, commInsertValues };
}
async function commissionRate(
  { companyId, currencyCode, fxRate, offloadDate }: OffloadCostingContext,
  commCurrency: string
) {
  // Commission FX: resolve independently — may differ from both USD and container ccy.
  let resolvedCommFxRate: number;
  if (commCurrency === "USD") {
    resolvedCommFxRate = 1;
  } else if (commCurrency === currencyCode.toUpperCase()) {
    resolvedCommFxRate = fxRate;
  } else {
    // Phase 19 C (M2): the recorded factory rate on or before the offload date
    // (manual, else recorded auto), or 409 FACTORY_FX_RATE_REQUIRED. It used to
    // fetch an external rate (never recorded) and mark it confirmed.
    try {
      resolvedCommFxRate = toMoney(
        (await factoryDocumentRate(db, companyId, commCurrency, offloadDate)).rate
      ).toNumber();
    } catch (err: unknown) {
      if (err instanceof FactoryFxRateRequiredError)
        return { ok: false as const, httpStatus: 409 as const, body: err.body };
      return {
        ok: false as const,
        httpStatus: 400 as const,
        body: {
          message: `Cannot resolve FX rate for commission currency ${commCurrency} on ${offloadDate}. ${getErrorMessage(err)}`,
        },
      };
    }
  }

  return { ok: true as const, resolvedCommFxRate };
}
/** The rate a charge posts at: its own, or the container's when it is in the container's currency. */
function ownChargeRate(
  given: unknown,
  currency: string,
  container: Pick<OffloadCostingContext, "currencyCode" | "fxRate">,
  amount: number
) {
  if (given) return given;
  const foreign = currency !== "USD" && currency.toUpperCase() !== container.currencyCode.toUpperCase();
  return foreign && amount > 0 ? null : container.fxRate;
}
/** A freight or other charge of an offload in USD, or the refusal when it has no usable rate. */
export function offloadCharge(
  ctx: OffloadCostingContext,
  currency: string,
  given: unknown,
  amount: number,
  label: string
) {
  return chargeAmount(currency, ownChargeRate(given, currency, ctx, amount), amount, label);
}
function chargeAmount(currency: string, rate: unknown, amount: number, label: string) {
  const fx = parseMoneyInput(rate);
  if (currency !== "USD" && amount > 0 && (!fx || fx.lte(0))) {
    return {
      ok: false as const,
      httpStatus: 400 as const,
      body: { message: label + " FX rate must be a positive number" },
    };
  }
  const fxRate = fx ? fx.toNumber() : 0;
  const usd = currency === "USD" ? amount : lineAmount(amount, fxRate).toNumber();
  return { ok: true as const, fxRate, usd };
}
