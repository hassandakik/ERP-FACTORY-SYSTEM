import { offloadCommission, chargeAmount, ownChargeRate } from "./offloadCurrencyAmounts";
import Decimal from "decimal.js";

import { toMoney } from "../../../lib/money";
import { computeContainerLandedCost } from "../costing-engine/containerLandedCost";
import { getOrCreateLedgerAccount } from "../../../routes/factory/helpers/_helpers";
import type { OffloadCostingContext, OffloadCosting } from "./offloadCostingTypes";
export type {
  OffloadCommissionInput,
  OffloadAdditionalChargeInput,
  OffloadCostingContext,
  OffloadCosting,
} from "./offloadCostingTypes";

export async function computeOffloadCosting(ctx: OffloadCostingContext): Promise<OffloadCosting> {
  const {
    companyId,
    container,
    currencyCode,
    fxRate,
    declaredKg,
    dReceivedKg,
    baseCostPerKg,
    freightVal,
    otherChargesVal,
    additionalChargesArr,
    dutyVal,
    dutyStatus,
    effectiveFreightSupplierId,
    reqFreightCurrencyCode,
    reqFreightFxRate,
    reqFreightAccountId,
    reqOtherChargesCurrencyCode,
    reqOtherChargesFxRate,
    reqOtherChargesSupplierId,
    reqOtherChargesAccountId,
  } = ctx;
  const commissionResult = await offloadCommission(ctx);
  if (!commissionResult.ok) return commissionResult;
  const { commTotalVal, commCurrencyForUsd, commFxRateForUsd, commInsertValues } = commissionResult;
  const resolveFreightCcy = () => reqFreightCurrencyCode || currencyCode;
  const freightCcy = resolveFreightCcy();
  const freight = chargeAmount(
    freightCcy,
    ownChargeRate(reqFreightFxRate, freightCcy, ctx, freightVal),
    freightVal,
    "Freight"
  );
  if (!freight.ok) return freight;
  const { fxRate: freightFxRateVal, usd: freightUsd } = freight;
  const resolveOcCcy = () => reqOtherChargesCurrencyCode || currencyCode;
  const ocCcy = resolveOcCcy();
  const resolveOther = () =>
    chargeAmount(
      ocCcy,
      ownChargeRate(reqOtherChargesFxRate, ocCcy, ctx, otherChargesVal),
      otherChargesVal,
      "Other charges"
    );
  const other = resolveOther();
  if (!other.ok) return other;
  const { fxRate: ocFxRateVal, usd: ocUsd } = other;
  // ── Build container snapshot for the shared landed-cost helper ────────────
  // All financial fields (inclusive cost/kg, finalPayableAmount, USD totals) are
  // computed by the single authoritative helper to eliminate duplicate logic that
  // could drift from the recalc tool or rawStockContainerRoutes.
  const containerSnapshot = {
    ...container,
    currencyCode,
    ratePerKg: String(baseCostPerKg),
    totalKg: container.totalKg,
    declaredKg: String(declaredKg),
    actualReceivedKg: dReceivedKg.toDecimalPlaces(3).toFixed(3),
    // Container FX confirmed — was resolved above before any charges were processed.
    fxRateToUsd: String(fxRate),
    fxRateToUsdOffload: String(fxRate),
    fxRateConfirmed: true,
    // Freight FX confirmed (user-supplied rate, or container FX for same-ccy freight).
    freight: String(freightVal),
    freightCurrencyCode: freightCcy,
    freightFxRateToUsd: String(freightFxRateVal),
    freightFxRateConfirmed: true,
    // Duty (CONFIRMED includes the amount; PENDING/NONE → zero in the helper).
    dutyAmount: String(dutyVal),
    dutyStatus: dutyStatus as string,
    // OC and commission are passed as explicit row/record args to avoid double-counting.
    otherCharges: "0",
    commissionAmount: "0",
  };
  // The charge/commission arguments here are three- and four-field literals
  // holding just the amount, currency and FX state, passed against the helper's
  // structural `ChargeMoneyFields` parameter type (full $inferSelect rows also
  // satisfy it). The container itself is still a synthesised snapshot with
  // charge fields zeroed so they are not counted twice — hence the one
  // remaining `as unknown as` conversion on the first argument.
  //
  // OC as a single per-row entry so the helper uses the confirmed-FX code path.
  const ocRowsForHelper: {
    amount: string;
    currencyCode: string;
    fxRateToUsd: string;
    fxRateConfirmed: boolean;
  }[] =
    otherChargesVal > 0
      ? [
          {
            amount: String(otherChargesVal),
            currencyCode: ocCcy,
            fxRateToUsd: String(ocFxRateVal),
            fxRateConfirmed: true,
          },
        ]
      : [];
  // Additional charges: confirmed when an explicit rate was supplied for a
  // non-container-currency charge; same-ccy charges need no separate rate.
  const addlForHelper: { amount: string; currencyCode: string; fxRateToUsd: string; fxRateConfirmed: boolean }[] =
    additionalChargesArr.map((c) => ({
      amount: c.amount || "0",
      currencyCode: c.currencyCode || currencyCode,
      fxRateToUsd: c.fxRateToUsd || (c.currencyCode === "USD" ? "1" : String(fxRate)),
      fxRateConfirmed: !!(c.fxRateToUsd && toMoney(c.fxRateToUsd).gt(0)),
    }));

  // Commission record: confirmed (rate was resolved above or is 1 for USD).
  const commissionForHelper: {
    commissionTotal: string;
    currencyCode: string | undefined;
    fxRateToUsd: string;
    fxRateConfirmed: boolean;
  } | null = commInsertValues
    ? {
        commissionTotal: String(commTotalVal),
        currencyCode: commInsertValues.currencyCode,
        fxRateToUsd: String(commFxRateForUsd),
        fxRateConfirmed: true,
      }
    : null;

  const helperResult = computeContainerLandedCost(
    containerSnapshot,
    addlForHelper,
    commissionForHelper,
    ocRowsForHelper
  );

  if (helperResult.fxUnresolved) {
    return {
      ok: false,
      httpStatus: 400,
      body: {
        message:
          "One or more charges have an unresolved exchange rate. " +
          "Provide explicit FX rates for all non-USD charges in a currency different from the container.",
      },
    };
  }

  const dInclusiveCostPerKg = new Decimal(helperResult.costPerKg);
  const dCostPerKgUsd = new Decimal(helperResult.costPerKgUsd);
  const finalPayableAmount = new Decimal(helperResult.fullCost).toDecimalPlaces(6).toFixed(6);
  const finalPayableAmountUsd = new Decimal(helperResult.fullCostUsd).toDecimalPlaces(6).toFixed(6);
  const resolveNewStatus = () =>
    dReceivedKg.lt(new Decimal(declaredKg).minus(new Decimal("0.001"))) ? "PARTIALLY_RECEIVED" : "OFFLOADED";
  const newStatus = resolveNewStatus();
  // ── Pre-fetch ledger accounts BEFORE opening the transaction ──────────────
  // getOrCreateLedgerAccount uses the raw db connection and must not run inside
  // a transaction (it performs its own upsert). We resolve all IDs here so the
  // transaction body only uses tx.* calls and stays fully atomic.
  const chargesPayableAcctId = await getOrCreateLedgerAccount(
    companyId,
    "FACTORY_CHARGES_PAYABLE",
    "Factory Charges Payable"
  );
  // The expense (debit) account of the freight / other-charges voucher. On the
  // supplier path the request's account is the expense account; on the
  // own-account path the request's account is the one that paid (the credit
  // leg), so the expense goes to the system expense account. Resolving it only
  // for the supplier path left own-account vouchers with an expense line that
  // posted to no account (2026-10 accounting audit: 13 such lines in production).
  const freightExpenseAcctId =
    freightVal > 0
      ? effectiveFreightSupplierId && reqFreightAccountId
        ? parseInt(reqFreightAccountId)
        : await getOrCreateLedgerAccount(companyId, "FACTORY_FREIGHT_EXPENSE", "Freight Expense", "Direct Expense")
      : null;
  const ocExpenseAcctId =
    otherChargesVal > 0
      ? reqOtherChargesSupplierId && reqOtherChargesAccountId
        ? parseInt(reqOtherChargesAccountId)
        : await getOrCreateLedgerAccount(companyId, "FACTORY_OC_EXPENSE", "Other Charges Expense", "Direct Expense")
      : null;

  return {
    ok: true,
    commTotalVal,
    commCurrencyForUsd,
    commFxRateForUsd,
    commInsertValues,
    freightCcy,
    freightFxRateVal,
    freightUsd,
    ocCcy,
    ocFxRateVal,
    ocUsd,
    dInclusiveCostPerKg,
    dCostPerKgUsd,
    finalPayableAmount,
    finalPayableAmountUsd,
    newStatus,
    chargesPayableAcctId,
    freightExpenseAcctId,
    ocExpenseAcctId,
  };
}
