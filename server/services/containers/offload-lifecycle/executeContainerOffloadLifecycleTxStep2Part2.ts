// Extracted from ./executeContainerOffloadLifecycleTxStep2.ts
import { eq } from "drizzle-orm";
import type { DbTransaction } from "../../../db";
import * as schema from "@shared/schema";
import { postChargeVouchers } from "./charge-vouchers";
import { amount, ContainerOffloadLifecycleError, ContainerOffloadLifecycleInput } from "./types";
import { toMoney } from "../../../lib/money";
import { adjustInventory, receiveInventoryAtValue } from "../../../inventoryHelper";
import { type OffloadCostCorrectionApprover } from "./assertOffloadCurrencyValuedTx";
import { executeContainerOffloadLifecycleTxStep1 } from "./executeContainerOffloadLifecycleTxStep1";

export async function executeContainerOffloadLifecycleTxStep2Part2(
  entries: Pick<
    Awaited<ReturnType<typeof executeContainerOffloadLifecycleTxStep1>>,
    | "additionalCostPerBale"
    | "container"
    | "correctionLines"
    | "entries"
    | "existingOffload"
    | "lineItems"
    | "previousBeforeCutover"
    | "previousOffloadDate"
    | "purchaseOrders"
    | "requestsCorrection"
    | "roundingDifference"
    | "storedItems"
    | "totalBales"
    | "totalCharges"
    | "validCorrectionIds"
  >["entries"],
  additionalCostPerBale: Pick<
    Awaited<ReturnType<typeof executeContainerOffloadLifecycleTxStep1>>,
    | "additionalCostPerBale"
    | "container"
    | "correctionLines"
    | "entries"
    | "existingOffload"
    | "lineItems"
    | "previousBeforeCutover"
    | "previousOffloadDate"
    | "purchaseOrders"
    | "requestsCorrection"
    | "roundingDifference"
    | "storedItems"
    | "totalBales"
    | "totalCharges"
    | "validCorrectionIds"
  >["additionalCostPerBale"],
  roundingDifference: Pick<
    Awaited<ReturnType<typeof executeContainerOffloadLifecycleTxStep1>>,
    | "additionalCostPerBale"
    | "container"
    | "correctionLines"
    | "entries"
    | "existingOffload"
    | "lineItems"
    | "previousBeforeCutover"
    | "previousOffloadDate"
    | "purchaseOrders"
    | "requestsCorrection"
    | "roundingDifference"
    | "storedItems"
    | "totalBales"
    | "totalCharges"
    | "validCorrectionIds"
  >["roundingDifference"],
  tx: DbTransaction,
  input: ContainerOffloadLifecycleInput & OffloadCostCorrectionApprover,
  storedItems: Pick<
    Awaited<ReturnType<typeof executeContainerOffloadLifecycleTxStep1>>,
    | "additionalCostPerBale"
    | "container"
    | "correctionLines"
    | "entries"
    | "existingOffload"
    | "lineItems"
    | "previousBeforeCutover"
    | "previousOffloadDate"
    | "purchaseOrders"
    | "requestsCorrection"
    | "roundingDifference"
    | "storedItems"
    | "totalBales"
    | "totalCharges"
    | "validCorrectionIds"
  >["storedItems"],
  purchaseOrders: Pick<
    Awaited<ReturnType<typeof executeContainerOffloadLifecycleTxStep1>>,
    | "additionalCostPerBale"
    | "container"
    | "correctionLines"
    | "entries"
    | "existingOffload"
    | "lineItems"
    | "previousBeforeCutover"
    | "previousOffloadDate"
    | "purchaseOrders"
    | "requestsCorrection"
    | "roundingDifference"
    | "storedItems"
    | "totalBales"
    | "totalCharges"
    | "validCorrectionIds"
  >["purchaseOrders"],
  container: Pick<
    Awaited<ReturnType<typeof executeContainerOffloadLifecycleTxStep1>>,
    | "additionalCostPerBale"
    | "container"
    | "correctionLines"
    | "entries"
    | "existingOffload"
    | "lineItems"
    | "previousBeforeCutover"
    | "previousOffloadDate"
    | "purchaseOrders"
    | "requestsCorrection"
    | "roundingDifference"
    | "storedItems"
    | "totalBales"
    | "totalCharges"
    | "validCorrectionIds"
  >["container"],
  totalCharges: Pick<
    Awaited<ReturnType<typeof executeContainerOffloadLifecycleTxStep1>>,
    | "additionalCostPerBale"
    | "container"
    | "correctionLines"
    | "entries"
    | "existingOffload"
    | "lineItems"
    | "previousBeforeCutover"
    | "previousOffloadDate"
    | "purchaseOrders"
    | "requestsCorrection"
    | "roundingDifference"
    | "storedItems"
    | "totalBales"
    | "totalCharges"
    | "validCorrectionIds"
  >["totalCharges"],
  totalBales: Pick<
    Awaited<ReturnType<typeof executeContainerOffloadLifecycleTxStep1>>,
    | "additionalCostPerBale"
    | "container"
    | "correctionLines"
    | "entries"
    | "existingOffload"
    | "lineItems"
    | "previousBeforeCutover"
    | "previousOffloadDate"
    | "purchaseOrders"
    | "requestsCorrection"
    | "roundingDifference"
    | "storedItems"
    | "totalBales"
    | "totalCharges"
    | "validCorrectionIds"
  >["totalBales"]
) {
  for (let index = 0; index < entries.length; index += 1) {
    const [stockItemId, item] = entries[index];
    if (item.totalQuantity.isZero()) continue;
    let offloadValue = item.weightedRateSum.plus(item.totalQuantity.times(additionalCostPerBale)).toDecimalPlaces(2);
    if (index === entries.length - 1 && !roundingDifference.isZero()) {
      offloadValue = offloadValue.plus(roundingDifference);
    }
    const adjustedRate = offloadValue.dividedBy(item.totalQuantity);
    if (!adjustedRate.isFinite()) {
      throw new ContainerOffloadLifecycleError(
        `Calculated rate is invalid for stock item ${stockItemId}.`,
        409,
        "CONTAINER_OFFLOAD_RATE_INVALID"
      );
    }

    if (item.totalQuantity.isNegative()) {
      // A net-negative PO line returns stock: issued at the row's cost.
      const issued = await adjustInventory(
        tx,
        input.locationId,
        stockItemId,
        item.totalQuantity.toNumber(),
        input.companyId,
        undefined,
        `container-offload:${input.containerId}`
      );
      storedItems.push({
        stockItemId,
        quantity: item.totalQuantity,
        rate: adjustedRate,
        totalValue: offloadValue,
        valueMoved: toMoney(issued.valueDelta),
        cogsVariance: offloadValue.minus(toMoney(issued.valueDelta)),
      });
      continue;
    }

    // The receipt moves the sub-ledger by the line's exact landed value. Into
    // negative stock it first settles the shortage (negative-stock policy):
    // the sub-ledger takes back the shortage's provisional value and the
    // difference to what the receipt paid for those bales goes to COGS on
    // the stock-in journal (cogs_variance).
    const received = await receiveInventoryAtValue(tx, {
      locationId: input.locationId,
      stockItemId,
      quantity: item.totalQuantity,
      value: offloadValue,
      companyId: input.companyId,
      // Not a voucher id: the layer's source_voucher_id references vouchers.
      sourceVoucherType: `container-offload:${input.containerId}`,
    });
    storedItems.push({
      stockItemId,
      quantity: item.totalQuantity,
      rate: adjustedRate,
      totalValue: offloadValue,
      valueMoved: toMoney(received.valueDelta),
      cogsVariance: toMoney(received.shortageSettlementVariance),
    });
  }

  await tx
    .update(schema.containers)
    .set({
      status: "OFFLOADED",
      offloadDate: input.offloadDate,
      dutyFee: amount(input.duties).greaterThan(0) ? input.duties : "0",
    })
    .where(eq(schema.containers.id, input.containerId));

  for (const po of purchaseOrders) {
    if (!po.voucherId) continue;
    await tx
      .update(schema.vouchers)
      .set({ description: `Purchase Order ${po.poNumber} - Container ${container.containerNumber} (Offloaded)` })
      .where(eq(schema.vouchers.id, po.voucherId));
  }

  await postChargeVouchers(tx, container, input.companyId, input);

  const [offload] = await tx
    .insert(schema.containerOffloads)
    .values({
      containerId: input.containerId,
      locationId: input.locationId,
      duties: input.duties,
      officeCharges: input.officeCharges,
      transferCharges: input.transferCharges,
      transportFees: input.transportFees,
      totalCharges: totalCharges.toFixed(2),
      totalBales: totalBales.toFixed(3),
      additionalCostPerBale: additionalCostPerBale.toFixed(2),
      offloadedAt: new Date(`${input.offloadDate}T00:00:00.000Z`),
    })
    .returning();
  return { offload };
}
