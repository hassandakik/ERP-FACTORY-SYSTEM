// Extracted from ./rawStockOffloadRoutesStep.ts
import { db } from "../../../db";
import { factoryContainers, factorySuppliers } from "@shared/schema";
import { eq, and } from "drizzle-orm";
import { parseMoneyInput } from "../../../lib/money";
import { allLedgerAccountsOwned } from "../../helpers/companyOwnership";
import type { Request, Response } from "express";

export async function rawStockOffloadRoutesStepStep1(
  req: { req: Request; res: Response }["req"],
  res: { req: Request; res: Response }["res"]
) {
  const companyId = req.session.factoryCompanyId || req.session.currentCompanyId;
  if (!companyId)
    return {
      done: true as const,
      value: { done: true as const, value: res.status(400).json({ message: "No company selected" }) },
    };

  const {
    containerId,
    receivedKg,
    costPerKg,
    commission,
    currencyCode: reqCurrencyCode,
    fxRateToUsd: reqFxRate,
    freight: reqFreight,
    freightAccountId: reqFreightAccountId,
    freightSupplierId: reqFreightSupplierId,
    freightCurrencyCode: reqFreightCurrencyCode,
    freightFxRate: reqFreightFxRate,
    otherCharges: reqOtherCharges,
    otherChargesAccountId: reqOtherChargesAccountId,
    otherChargesSupplierId: reqOtherChargesSupplierId,
    otherChargesCurrencyCode: reqOtherChargesCurrencyCode,
    otherChargesFxRate: reqOtherChargesFxRate,
    dutyAmount: reqDutyAmount,
    dutyAccountId: reqDutyAccountId,
    dutyStatus: reqDutyStatus,
    dutyNotes: reqDutyNotes,
    additionalCharges: reqAdditionalCharges,
    offloadDate: reqOffloadDate,
    mixBatchAllocations: reqMixBatchAllocations,
    destination: reqDestination,
    idempotencyKey,
  } = req.body;
  if (!containerId)
    return {
      done: true as const,
      value: { done: true as const, value: res.status(400).json({ message: "Container ID is required" }) },
    };
  // Charge and commission accounts are body ids the path-based company scope never sees.
  const chargeAccountIds = [
    reqFreightAccountId,
    reqOtherChargesAccountId,
    reqDutyAccountId,
    commission?.ledgerAccountId,
    ...(Array.isArray(reqAdditionalCharges) ? reqAdditionalCharges : []).map(
      (charge: { ledgerAccountId?: unknown }) => charge?.ledgerAccountId
    ),
  ];
  if (!(await allLedgerAccountsOwned(companyId, chargeAccountIds))) {
    return {
      done: true as const,
      value: { done: true as const, value: res.status(400).json({ message: "Account not found" }) },
    };
  }

  // Validate receivedKg upfront — required for both first and subsequent receipts.
  // An explicit positive finite value is mandatory; the old `receivedKg || declaredKg`
  // fallback silently accepted a missing receivedKg and treated it as a full offload.
  const receivedKgInput = parseMoneyInput(receivedKg);
  if (!receivedKg || !receivedKgInput || receivedKgInput.lessThanOrEqualTo(0)) {
    return {
      done: true as const,
      value: {
        done: true as const,
        value: res.status(400).json({ message: "receivedKg must be a positive finite number" }),
      },
    };
  }

  const [container] = await db
    .select()
    .from(factoryContainers)
    .where(and(eq(factoryContainers.id, containerId), eq(factoryContainers.companyId, companyId)));

  if (!container)
    return {
      done: true as const,
      value: { done: true as const, value: res.status(404).json({ message: "Container not found" }) },
    };

  const [materialSupplier] = container.supplierId
    ? await db
        .select({ name: factorySuppliers.name })
        .from(factorySuppliers)
        .where(and(eq(factorySuppliers.id, container.supplierId), eq(factorySuppliers.companyId, companyId)))
    : [];
  return {
    done: false as const,
    companyId,
    containerId,
    receivedKg,
    costPerKg,
    commission,
    reqCurrencyCode,
    reqFxRate,
    reqFreight,
    reqFreightAccountId,
    reqFreightSupplierId,
    reqFreightCurrencyCode,
    reqFreightFxRate,
    reqOtherCharges,
    reqOtherChargesAccountId,
    reqOtherChargesSupplierId,
    reqOtherChargesCurrencyCode,
    reqOtherChargesFxRate,
    reqDutyAmount,
    reqDutyAccountId,
    reqDutyStatus,
    reqDutyNotes,
    reqAdditionalCharges,
    reqOffloadDate,
    reqMixBatchAllocations,
    reqDestination,
    idempotencyKey,
    container,
    materialSupplier,
  };
}
