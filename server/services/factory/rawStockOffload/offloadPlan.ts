import Decimal from "decimal.js";
import { and, eq } from "drizzle-orm";

import { factoryRawStock } from "@shared/schema";

import { db } from "../../../db";
import { parseMoneyInput } from "../../../lib/money";
import { RequestRefusal } from "../../../lib/requestRefusal";
import { CONTAINER_MANUAL_FX_INVALID, parseContainerManualFxRate } from "../containerManualFxRate";
import { FactoryFxRateRequiredError, factoryDocumentRate } from "../factoryDocumentFxRate";
import { computeOffloadCosting } from "./offloadCosting";
import { loadOffloadRequest, requestNumber } from "./offloadRequest";
import type { OffloadCharges, OffloadPlan, OffloadRequest, OffloadRequestBody } from "./offloadTypes";

export interface PlanContainerOffloadInput {
  companyId: number | null | undefined;
  body: OffloadRequestBody;
  /** The request's client date (getClientDate), used when the body sends no offloadDate. */
  clientDate: string;
}

/**
 * The offload's exchange rate. A container with a confirmed operator-entered
 * manual goods rate does not need a separate company-wide dated FX row; that
 * exception is limited to that exact container and currency, and every other
 * offload follows the dated-rate accounting rule.
 */
async function resolveOffloadFxRate(request: OffloadRequest, currencyCode: string, offloadDate: string) {
  const { container, companyId, body } = request;
  const ownsConfirmedManualFx =
    container.fxRateSource === "manual" &&
    container.fxRateConfirmed === true &&
    currencyCode.toUpperCase() === (container.currencyCode || "USD").toUpperCase();
  if (ownsConfirmedManualFx) {
    const manualRate = parseContainerManualFxRate(body.fxRateToUsd ?? container.fxRateToUsd, currencyCode);
    if (!manualRate) throw new RequestRefusal(400, { message: CONTAINER_MANUAL_FX_INVALID });
    return { fxRateText: manualRate.toFixed(), fxRate: manualRate.toNumber() };
  }
  try {
    const reqFxRate = body.fxRateToUsd;
    const ownRate =
      reqFxRate && requestNumber(reqFxRate) > 0 ? { rate: String(reqFxRate), confirmed: true } : undefined;
    const fxRateText = (await factoryDocumentRate(db, companyId, currencyCode, offloadDate, ownRate)).rate;
    return { fxRateText, fxRate: requestNumber(fxRateText) };
  } catch (rateError) {
    if (rateError instanceof FactoryFxRateRequiredError) throw new RequestRefusal(409, rateError.body);
    throw rateError;
  }
}

/**
 * Read the request's charges. Freight is credited to the container's dedicated
 * freight supplier when the request names neither a supplier nor an own account
 * — never to the material supplier, because freight may be paid through an own
 * account that has nothing to do with the material supplier.
 */
function readOffloadCharges(request: OffloadRequest): OffloadCharges {
  const { body, container } = request;
  const effectiveFreightSupplierId: number | null = body.freightSupplierId
    ? parseInt(body.freightSupplierId)
    : !body.freightAccountId && container.freightSupplierId
      ? container.freightSupplierId
      : null;
  return {
    effectiveFreightSupplierId,
    freightVal: requestNumber(body.freight || "0"),
    otherChargesVal: requestNumber(body.otherCharges || "0"),
    additionalChargesArr: Array.isArray(body.additionalCharges) ? body.additionalCharges : [],
    dutyVal: body.dutyStatus === "CONFIRMED" ? requestNumber(body.dutyAmount || "0") : 0,
    dutyStatus: body.dutyStatus || "NONE",
  };
}

function refuse(message: string): never {
  throw new RequestRefusal(400, { message });
}

/**
 * Every positive first-receipt charge must have a real double-entry
 * counterparty: costs are never saved to the daybook while the ledger journal
 * is silently omitted. For duties the chosen account is the credit account.
 */
export function checkOffloadChargeCounterparties(body: OffloadRequestBody, charges: OffloadCharges): void {
  if (charges.freightVal > 0 && !body.freightAccountId && !charges.effectiveFreightSupplierId) {
    refuse("Select the freight supplier or paying account before offloading.");
  }
  if (charges.otherChargesVal > 0 && !body.otherChargesAccountId && !body.otherChargesSupplierId) {
    refuse("Select the other-charges supplier or paying account before offloading.");
  }
  if (charges.dutyVal > 0 && !body.dutyAccountId) {
    refuse("Select the duty payment account before confirming duties and offloading.");
  }
  for (const extra of charges.additionalChargesArr) {
    const amount = parseMoneyInput(extra?.amount);
    if (amount?.greaterThan(0) && Number(Boolean(extra.ledgerAccountId)) + Number(Boolean(extra.supplierId)) !== 1) {
      refuse("Each positive additional charge needs exactly one paying account or supplier.");
    }
  }
}

/** A container already fully offloaded takes no further receipt. */
async function isSubsequentOffloadReceipt(request: OffloadRequest): Promise<boolean> {
  const [existingRawStock] = await db
    .select()
    .from(factoryRawStock)
    .where(and(eq(factoryRawStock.companyId, request.companyId), eq(factoryRawStock.containerId, request.containerId)));
  const isSubsequentReceipt = !!existingRawStock;
  if (isSubsequentReceipt && request.container.status === "OFFLOADED") {
    refuse("This container has already been fully offloaded");
  }
  return isSubsequentReceipt;
}

/**
 * Work out everything POST /api/factory/raw-stock/offload writes, before its
 * transaction opens. Throws a RequestRefusal carrying the exact status and
 * body the route has always answered with.
 */
export async function planContainerOffload(input: PlanContainerOffloadInput): Promise<OffloadPlan> {
  const request = await loadOffloadRequest(input.companyId, input.body);
  const { body, container, materialSupplier, companyId, containerId } = request;
  const supplierNarrationSuffix = materialSupplier?.name?.trim() ? ` - ${materialSupplier.name.trim()}` : "";
  const isSubsequentReceipt = await isSubsequentOffloadReceipt(request);

  const currencyCode = body.currencyCode || container.currencyCode || "USD";
  const offloadDate = body.offloadDate || input.clientDate;
  const mixBatchAllocationsArr = Array.isArray(body.mixBatchAllocations) ? body.mixBatchAllocations : [];
  const { fxRate, fxRateText } = await resolveOffloadFxRate(request, currencyCode, offloadDate);

  const declaredKg = container.totalKg || "0";
  const dReceivedKg = new Decimal(request.receivedKg);
  const differenceKg = new Decimal(declaredKg).minus(dReceivedKg).toDecimalPlaces(3).toFixed(3);
  const charges = readOffloadCharges(request);
  if (!isSubsequentReceipt) checkOffloadChargeCounterparties(body, charges);

  const costing = await computeOffloadCosting({
    companyId,
    containerId,
    container,
    currencyCode,
    fxRate,
    offloadDate,
    declaredKg,
    dReceivedKg,
    baseCostPerKg: body.costPerKg || container.ratePerKg || "0",
    commission: body.commission,
    ...charges,
    reqFreightCurrencyCode: body.freightCurrencyCode,
    reqFreightFxRate: body.freightFxRate,
    reqFreightAccountId: body.freightAccountId,
    reqOtherChargesCurrencyCode: body.otherChargesCurrencyCode,
    reqOtherChargesFxRate: body.otherChargesFxRate,
    reqOtherChargesSupplierId: body.otherChargesSupplierId,
    reqOtherChargesAccountId: body.otherChargesAccountId,
  });
  if (!costing.ok) throw new RequestRefusal(costing.httpStatus, costing.body);

  return {
    request,
    receipt: {
      isSubsequentReceipt,
      currencyCode,
      offloadDate,
      fxRate,
      fxRateText,
      declaredKg,
      dReceivedKg,
      differenceKg,
      mixBatchAllocationsArr,
      supplierNarrationSuffix,
    },
    charges,
    costing,
  };
}
