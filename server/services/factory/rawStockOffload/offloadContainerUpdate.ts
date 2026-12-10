import type { factoryContainers } from "@shared/schema";

import { requestNumber } from "./offloadRequest";
import type { OffloadPlan } from "./offloadTypes";

type ContainerUpdate = Partial<typeof factoryContainers.$inferInsert>;

/** How freight was paid, and through which supplier or own account. */
function freightColumns(plan: OffloadPlan): ContainerUpdate {
  const { body, container } = plan.request;
  const { effectiveFreightSupplierId, freightVal } = plan.charges;
  const reqFreightAccountId = body.freightAccountId;
  return {
    freight: String(freightVal),
    freightAccountId: reqFreightAccountId ? parseInt(reqFreightAccountId) : null,
    freightSupplierId: effectiveFreightSupplierId,
    // Record how freight was paid so the supplier balance formula
    // (isSupplierPaidFreight) does not default to "supplier" and
    // wrongly include own-account freight in the supplier's payable.
    freightPaidBy: effectiveFreightSupplierId
      ? "supplier"
      : reqFreightAccountId
        ? "own"
        : container.freightPaidBy || "supplier",
    // When own-account is used, persist the credit account so the
    // reverse-offload can correctly restore it without falling back
    // to the material supplier.
    freightOwnAccountId: !effectiveFreightSupplierId && reqFreightAccountId ? parseInt(reqFreightAccountId) : null,
  };
}

/** Other charges, commission and duty as this offload settles them. */
function chargeColumns(plan: OffloadPlan): ContainerUpdate {
  const { body, container } = plan.request;
  const { commTotalVal, commCurrencyForUsd, commFxRateForUsd, ocCcy } = plan.costing;
  const { offloadDate } = plan.receipt;
  const { dutyStatus } = plan.charges;
  const hasCommission = commTotalVal > 0;
  return {
    otherCharges: String(plan.charges.otherChargesVal),
    otherChargesCurrencyCode: ocCcy || null,
    otherChargesAccountId: body.otherChargesAccountId ? parseInt(body.otherChargesAccountId) : null,
    otherChargesSupplierId: body.otherChargesSupplierId ? parseInt(body.otherChargesSupplierId) : null,
    commissionAmount: hasCommission ? String(commTotalVal) : container.commissionAmount || "0",
    commissionCurrencyCode: hasCommission ? commCurrencyForUsd : container.commissionCurrencyCode || "USD",
    // Persist the resolved commission-specific FX rate so computeCorrectContainerCost
    // and repair scripts can use it without re-fetching.  When there is no commission
    // (commTotalVal == 0) clear all three fields so stale pre-offload values don't linger.
    commissionFxRateToUsd: hasCommission ? String(commFxRateForUsd) : null,
    commissionFxRateConfirmed: hasCommission,
    commissionFxRateDate: hasCommission ? offloadDate : null,
    dutyAmount: dutyStatus !== "NONE" ? String(requestNumber(body.dutyAmount || "0")) : null,
    dutyAccountId: body.dutyAccountId ? parseInt(body.dutyAccountId) : null,
    dutyStatus: dutyStatus,
    dutyNotes: body.dutyNotes || null,
  };
}

/** The container as it stood before the offload, kept for reverse offload. */
function preOffloadColumns(container: typeof factoryContainers.$inferSelect): ContainerUpdate {
  return {
    preOffloadFreight: container.freight || "0",
    preOffloadFreightCurrencyCode: container.freightCurrencyCode || container.currencyCode || "USD",
    preOffloadFreightAccountId: container.freightAccountId || null,
    preOffloadFreightSupplierId: container.freightSupplierId || null,
    preOffloadOtherCharges: container.otherCharges || "0",
    preOffloadOtherChargesAccountId: container.otherChargesAccountId || null,
    preOffloadOtherChargesSupplierId: container.otherChargesSupplierId || null,
    preOffloadStatus: container.status,
    preOffloadCommissionAmount: container.commissionAmount || "0",
    preOffloadCommissionCurrencyCode: container.commissionCurrencyCode || "USD",
    preOffloadCommissionAccountId: container.commissionAccountId || null,
    preOffloadCommissionSupplierId: container.commissionSupplierId || null,
    preOffloadCommissionNotes: container.commissionNotes || null,
  };
}

/** The first receipt's container update: status, financials and pre-offload snapshot. */
export function firstReceiptContainerUpdate(plan: OffloadPlan): ContainerUpdate {
  const { body, container } = plan.request;
  const { declaredKg, dReceivedKg, differenceKg, currencyCode, fxRate, offloadDate } = plan.receipt;
  const { newStatus, finalPayableAmount, finalPayableAmountUsd, dCostPerKgUsd } = plan.costing;
  return {
    status: newStatus,
    declaredKg: String(declaredKg),
    actualReceivedKg: dReceivedKg.toDecimalPlaces(3).toFixed(3),
    finalPayableAmount: finalPayableAmount,
    differenceKg: differenceKg,
    currencyCode: currencyCode,
    fxRateToUsd: String(fxRate),
    // fxRate was already resolved (explicit rate, USD, a fetched live rate, or
    // the container's own already-confirmed rate) — never left at the unset
    // default — so this offload's rate is confirmed. Without this flag, every
    // freshly-offloaded non-USD container would still read back as "unresolved"
    // everywhere fxRateConfirmed is checked (recalc, reverse-offload, supplier
    // balance reconciliation), even though the rate is known-good.
    fxRateConfirmed: true,
    fxRateToUsdOffload: String(fxRate),
    fxRateDateOffload: offloadDate,
    ratePerKgUsd: dCostPerKgUsd.toDecimalPlaces(6).toFixed(6),
    finalPayableAmountUsd: finalPayableAmountUsd,
    ...freightColumns(plan),
    ...chargeColumns(plan),
    ...preOffloadColumns(container),
    destination: body.destination ? String(body.destination).trim() : container.destination || null,
    updatedAt: new Date(),
  };
}
