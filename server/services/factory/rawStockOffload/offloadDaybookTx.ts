import type { DbTransaction } from "../../../db";
import { toMoney } from "../../../lib/money";
import { resolveStoredFxRateOrThrow } from "../currencyConversion";
import { writeDaybookEntry } from "../factoryDaybookWriter";
import { requestNumber } from "./offloadRequest";
import type { OffloadAdditionalChargeRow } from "./offloadStockTx";
import type { OffloadPlan, OffloadStockResult } from "./offloadTypes";

/**
 * The base-material and commission daybook entries of a first receipt. The
 * value is THIS receipt's kg, not the full container: for a partial first
 * receipt only what was actually received today is an economic event today.
 */
async function writeStockDaybookTx(tx: DbTransaction, plan: OffloadPlan, stock: OffloadStockResult) {
  const { companyId, containerId, container } = plan.request;
  const { offloadDate, supplierNarrationSuffix, dReceivedKg, currencyCode, fxRate } = plan.receipt;
  const { dInclusiveCostPerKg } = plan.costing;
  await writeDaybookEntry(tx, {
    companyId,
    txDate: offloadDate,
    txType: "OFFLOAD_RAW_STOCK",
    referenceId: stock.rawStock.id,
    referenceTable: "factory_raw_stock",
    description: `Offloaded container ${container.containerNumber}${supplierNarrationSuffix}: ${dReceivedKg.toDecimalPlaces(3).toFixed(3)} kg at ${dInclusiveCostPerKg.toDecimalPlaces(6).toFixed(6)}/kg (inclusive)`,
    currencyCode,
    amountCurrency: dReceivedKg.times(dInclusiveCostPerKg).toDecimalPlaces(6).toNumber(),
    fxRateToUsd: fxRate,
    metaJson: JSON.stringify({ containerId, sourceType: "BASE_MATERIAL" }),
  });
  const commissionRecord = stock.commission;
  if (!commissionRecord) return;
  await writeDaybookEntry(tx, {
    companyId,
    txDate: offloadDate,
    txType: "COMMISSION",
    referenceId: commissionRecord.id,
    referenceTable: "factory_container_commissions",
    description: `Commission for ${commissionRecord.personName} on container ${container.containerNumber}`,
    currencyCode: commissionRecord.currencyCode || "USD",
    amountCurrency: toMoney(commissionRecord.commissionTotal).toNumber(),
    fxRateToUsd: resolveStoredFxRateOrThrow(
      commissionRecord.currencyCode,
      commissionRecord.fxRateToUsd,
      commissionRecord.fxRateConfirmed
    ),
    metaJson: JSON.stringify({ containerId, sourceType: "COMMISSION", commissionId: commissionRecord.id }),
  });
}

/** Freight, other-charge and duty daybook entries of a first receipt. */
async function writeContainerChargeDaybookTx(tx: DbTransaction, plan: OffloadPlan) {
  const { companyId, containerId, container } = plan.request;
  const { offloadDate, currencyCode, fxRate } = plan.receipt;
  const { freightVal, otherChargesVal, dutyVal } = plan.charges;
  const { freightCcy, freightFxRateVal, ocCcy, ocFxRateVal } = plan.costing;
  const entry = { companyId, txDate: offloadDate, referenceId: containerId, referenceTable: "factory_containers" };
  if (freightVal > 0) {
    await writeDaybookEntry(tx, {
      ...entry,
      txType: "FREIGHT",
      description: `Freight on container ${container.containerNumber}`,
      currencyCode: freightCcy,
      amountCurrency: freightVal,
      fxRateToUsd: freightCcy === "USD" ? 1 : freightFxRateVal,
      metaJson: JSON.stringify({ containerId, sourceType: "FREIGHT" }),
    });
  }
  if (otherChargesVal > 0) {
    await writeDaybookEntry(tx, {
      ...entry,
      txType: "OTHER_CHARGE",
      description: `Other charges on container ${container.containerNumber}`,
      currencyCode: ocCcy,
      amountCurrency: otherChargesVal,
      fxRateToUsd: ocCcy === "USD" ? 1 : ocFxRateVal,
      metaJson: JSON.stringify({ containerId, sourceType: "CONTAINER_OC" }),
    });
  }
  if (dutyVal > 0) {
    await writeDaybookEntry(tx, {
      ...entry,
      txType: "DUTY",
      description: `Duty on container ${container.containerNumber}`,
      currencyCode,
      amountCurrency: dutyVal,
      fxRateToUsd: fxRate,
      metaJson: JSON.stringify({ containerId, sourceType: "DUTY" }),
    });
  }
}

/** One OTHER_CHARGE daybook entry per positive inserted additional charge. */
async function writeAdditionalChargeDaybookTx(
  tx: DbTransaction,
  plan: OffloadPlan,
  insertedCharges: OffloadAdditionalChargeRow[]
) {
  const { companyId, containerId, container } = plan.request;
  const { offloadDate, currencyCode, fxRate } = plan.receipt;
  for (const insertedCharge of insertedCharges) {
    const chargeAmount = toMoney(insertedCharge.amount).toNumber();
    if (!(chargeAmount > 0)) continue;
    await writeDaybookEntry(tx, {
      companyId,
      txDate: offloadDate,
      txType: "OTHER_CHARGE",
      referenceId: containerId,
      description: `${insertedCharge.description} on container ${container.containerNumber}`,
      referenceTable: "factory_containers",
      currencyCode: insertedCharge.currencyCode || currencyCode,
      amountCurrency: chargeAmount,
      fxRateToUsd: requestNumber(insertedCharge.fxRateToUsd || String(fxRate)),
      metaJson: JSON.stringify({ containerId, sourceType: "OFFLOAD_ADDITIONAL", chargeId: insertedCharge.id }),
    });
  }
}

/** Every daybook entry a first receipt writes, in the order the route always wrote them. */
export async function writeOffloadDaybookTx(
  tx: DbTransaction,
  plan: OffloadPlan,
  stock: OffloadStockResult,
  insertedCharges: OffloadAdditionalChargeRow[]
): Promise<void> {
  await writeStockDaybookTx(tx, plan, stock);
  await writeContainerChargeDaybookTx(tx, plan);
  await writeAdditionalChargeDaybookTx(tx, plan, insertedCharges);
}
