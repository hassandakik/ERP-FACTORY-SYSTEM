import { chargeRate, sumCharges, legacyCharges, positiveFx, type ChargeMoneyFields } from "./landedCostCharges";
/**
 * Shared, authoritative landed-cost computation for a factory container.
 *
 * Business rule: the full material value is based on the original agreed
 * container quantity (`totalKg || declaredKg`) and all landed charges are added
 * once. That fixed total value is then divided by the actual received weight,
 * so a shortage raises cost/kg and an overage lowers cost/kg without changing
 * the container's total value.
 */
import Decimal from "decimal.js";
import { factoryContainers } from "@shared/schema";
import { resolveFactoryOffloadValuationKg } from "@shared/factoryOffloadValuation";
import { resolveStoredFxRate } from "../currencyConversion";
import { FACTORY_COST_PRECISION, calculateCostLine, factoryCostDecimal } from "./factoryCostingEngine";
/** Compatibility export used by recalc and existing tests. */
export const COST_SCALE = FACTORY_COST_PRECISION.rate;

export interface ContainerLandedCostResult {
  valuationKg: number;
  allocationKg: number;
  fullCost: number;
  fullCostUsd: number;
  costPerKg: number;
  costPerKgUsd: number;
  fxUnresolved: boolean;
}

/** The container columns the landed-cost computation reads. */
export type LandedCostContainer = Pick<
  typeof factoryContainers.$inferSelect,
  | "actualReceivedKg"
  | "commissionAmount"
  | "currencyCode"
  | "declaredKg"
  | "dutyAmount"
  | "dutyStatus"
  | "freight"
  | "freightCurrencyCode"
  | "freightFxRateConfirmed"
  | "freightFxRateToUsd"
  | "fxRateConfirmed"
  | "fxRateToUsd"
  | "fxRateToUsdOffload"
  | "otherCharges"
  | "ratePerKg"
  | "totalKg"
> &
  // Synthesised offload snapshots omit these; an absent value reads as unset.
  Partial<
    Pick<
      typeof factoryContainers.$inferSelect,
      "commissionCurrencyCode" | "commissionFxRateConfirmed" | "commissionFxRateToUsd" | "otherChargesCurrencyCode"
    >
  >;

export function computeContainerLandedCost(
  container: LandedCostContainer,
  additionalCharges: ChargeMoneyFields[],
  commissionRecord: (ChargeMoneyFields & { commissionTotal?: string | null }) | null,
  otherChargesRows?: ChargeMoneyFields[]
): ContainerLandedCostResult {
  const containerCcy = container.currencyCode || "USD";
  const { fxRate, looksSet: fxLooksSet } = resolveStoredFxRate(
    containerCcy,
    container.fxRateToUsdOffload || container.fxRateToUsd,
    container.fxRateConfirmed
  );
  if (!fxLooksSet) {
    return {
      valuationKg: 0,
      allocationKg: 0,
      fullCost: 0,
      fullCostUsd: 0,
      costPerKg: 0,
      costPerKgUsd: 0,
      fxUnresolved: true,
    };
  }

  const originalCostBasisKg = factoryCostDecimal(
    resolveFactoryOffloadValuationKg({
      totalKg: container.totalKg,
      declaredKg: container.declaredKg,
      receivedKg: container.actualReceivedKg,
    }),
    "container.valuationKg"
  );
  if (originalCostBasisKg.lte(0)) {
    return {
      valuationKg: 0,
      allocationKg: 0,
      fullCost: 0,
      fullCostUsd: 0,
      costPerKg: 0,
      costPerKgUsd: 0,
      fxUnresolved: false,
    };
  }

  // Keep the numerator fixed from the agreed container quantity, but divide
  // that fixed total value by the actual received weight entered at offload.
  const receivedKg = factoryCostDecimal(container.actualReceivedKg || "0", "container.actualReceivedKg");
  const allocationKg = receivedKg.gt(0) ? receivedKg : originalCostBasisKg;
  const dFxRate = factoryCostDecimal(fxRate, "container.fxRateToUsd", { allowZero: false });
  const baseRate = factoryCostDecimal(container.ratePerKg || "0", "container.ratePerKg");
  const basePayable = calculateCostLine(originalCostBasisKg, baseRate).totalCost;
  const baseMaterialUsd = containerCcy === "USD" ? basePayable : basePayable.times(dFxRate);

  const { freightUsd, freightInContainerCcy, freightFxUnresolved } = freightCosts(container, containerCcy, dFxRate);
  const {
    local: ocInContainerCcy,
    usd: ocUsd,
    unresolved: ocFxUnresolved,
  } = otherChargesRows?.length
    ? sumCharges(otherChargesRows, containerCcy, dFxRate, "otherCharge.amount")
    : legacyCharges(container, containerCcy, dFxRate);
  const { commissionUsd, commissionInContainerCcy, commissionFxUnresolved } = commissionCosts(
    container,
    commissionRecord,
    containerCcy,
    dFxRate
  );
  const dutyValue =
    container.dutyStatus === "CONFIRMED"
      ? factoryCostDecimal(container.dutyAmount || "0", "container.dutyAmount")
      : new Decimal(0);
  const dutyUsd = containerCcy === "USD" ? dutyValue : dutyValue.times(dFxRate);

  const {
    local: additionalInContainerCcy,
    usd: additionalUsd,
    unresolved: additionalFxUnresolved,
  } = sumCharges(
    additionalCharges.filter((charge) => !charge.deletedAt),
    containerCcy,
    dFxRate,
    "additionalCharge.amount"
  );
  const totalCost = basePayable
    .plus(freightInContainerCcy)
    .plus(ocInContainerCcy)
    .plus(commissionInContainerCcy)
    .plus(dutyValue)
    .plus(additionalInContainerCcy);
  const totalUsd = baseMaterialUsd.plus(freightUsd).plus(ocUsd).plus(commissionUsd).plus(dutyUsd).plus(additionalUsd);

  return {
    valuationKg: originalCostBasisKg.toNumber(),
    allocationKg: allocationKg.toNumber(),
    fullCost: totalCost.toNumber(),
    fullCostUsd: totalUsd.toNumber(),
    costPerKg: totalCost.div(allocationKg).toDecimalPlaces(COST_SCALE).toNumber(),
    costPerKgUsd: totalUsd.div(allocationKg).toDecimalPlaces(COST_SCALE).toNumber(),
    fxUnresolved: commissionFxUnresolved || freightFxUnresolved || ocFxUnresolved || additionalFxUnresolved,
  };
}

function freightCosts(container: LandedCostContainer, containerCcy: string, dFxRate: Decimal) {
  const freightVal = factoryCostDecimal(container.freight || "0", "container.freight");
  const freightCcy = container.freightCurrencyCode || containerCcy;

  const rate = chargeRate(
    freightCcy,
    freightVal,
    { fxRateToUsd: container.freightFxRateToUsd, fxRateConfirmed: container.freightFxRateConfirmed },
    containerCcy,
    dFxRate
  );
  const dFreightFx = rate ?? new Decimal(0);
  const freightUsd = freightCcy === "USD" ? freightVal : freightVal.times(dFreightFx);
  const freightInContainerCcy =
    freightCcy === containerCcy ? freightVal : dFxRate.gt(0) ? freightUsd.div(dFxRate) : freightVal;

  return { freightUsd, freightInContainerCcy, freightFxUnresolved: rate === null };
}
function commissionCosts(
  container: LandedCostContainer,
  commissionRecord: Parameters<typeof computeContainerLandedCost>[2],
  containerCcy: string,
  dFxRate: Decimal
) {
  let commissionUsd = new Decimal(0);
  let commissionInContainerCcy = new Decimal(0);
  let commissionFxUnresolved = false;

  function applyCommissionFx(amount: Decimal, currency: string, commissionFx: Decimal): void {
    if (currency === "USD") {
      commissionUsd = amount;
      commissionInContainerCcy = containerCcy === "USD" ? amount : amount.div(dFxRate);
    } else if (currency === containerCcy) {
      commissionInContainerCcy = amount;
      commissionUsd = amount.times(dFxRate);
    } else {
      commissionUsd = amount.times(commissionFx);
      commissionInContainerCcy = commissionUsd.div(dFxRate);
    }
  }

  if (commissionRecord) {
    const amount = factoryCostDecimal(commissionRecord.commissionTotal || "0", "commission.commissionTotal");
    const currency = commissionRecord.currencyCode || containerCcy;
    const rawFx = positiveFx(commissionRecord.fxRateToUsd);
    const confirmed = commissionRecord.fxRateConfirmed === true;
    const applyRecordedCommission = () => {
      if (currency === "USD") return applyCommissionFx(amount, "USD", new Decimal(1));
      if (currency === containerCcy) return applyCommissionFx(amount, currency, dFxRate);
      if (rawFx && confirmed) return applyCommissionFx(amount, currency, rawFx);
      const snapshotFx = positiveFx(container.commissionFxRateToUsd);
      const snapshotConfirmed = container.commissionFxRateConfirmed === true;
      if (snapshotFx && snapshotConfirmed) applyCommissionFx(amount, currency, snapshotFx);
      else commissionFxUnresolved = true;
    };
    applyRecordedCommission();
  } else {
    applySnapshot();
  }
  function applySnapshot() {
    const amount = factoryCostDecimal(container.commissionAmount || "0", "container.commissionAmount");
    const currency = container.commissionCurrencyCode || containerCcy;
    if (currency === "USD") {
      applyCommissionFx(amount, "USD", new Decimal(1));
    } else if (currency === containerCcy) {
      applyCommissionFx(amount, currency, dFxRate);
    } else {
      const snapshotFx = positiveFx(container.commissionFxRateToUsd);
      const snapshotConfirmed = container.commissionFxRateConfirmed === true;
      if (snapshotFx && snapshotConfirmed) {
        applyCommissionFx(amount, currency, snapshotFx);
      } else if (amount.gt(0)) {
        commissionFxUnresolved = true;
      }
    }
  }

  return { commissionUsd, commissionInContainerCcy, commissionFxUnresolved };
}
