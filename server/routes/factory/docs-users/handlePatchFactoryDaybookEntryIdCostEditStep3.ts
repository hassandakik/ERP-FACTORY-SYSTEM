// Extracted from ./registerFactoryDaybookEditRoutesPart2.ts
import { toPositiveInteger } from "@shared/typeGuards";
import { resolveStoredFxRate, UnresolvedExchangeRateError } from "../../../services/factory/currencyConversion";
import {
  factoryContainerCommissions,
  factoryContainers,
  factoryDaybookEntries,
  factoryDutyAuditLog,
  factoryOffloadAdditionalCharges,
} from "@shared/schema";
import { and, eq } from "drizzle-orm";
import { toMoney } from "../../../lib/money";
import { syncContainerCommissionJournalTx } from "../../../services/factory/containerCommissionJournal";
import type { DbTransaction } from "../../../db";
import type { handlePatchFactoryDaybookEntryIdCostEditStep2 } from "./handlePatchFactoryDaybookEntryIdCostEditStep2";
import type { handlePatchFactoryDaybookEntryIdCostEditStep1 } from "./handlePatchFactoryDaybookEntryIdCostEditStep1";

export async function handlePatchFactoryDaybookEntryIdCostEditStep3(
  {
    sourceType,
    container,
    entry,
    parsedAmount,
    newCurrencyCode,
    requestFx,
    amountText,
    entryId,
    companyId,
    reason,
    userId,
  }: Pick<
    Extract<Awaited<ReturnType<typeof handlePatchFactoryDaybookEntryIdCostEditStep2>>, { done: false }>,
    "sourceType" | "container"
  > &
    Pick<
      Extract<Awaited<ReturnType<typeof handlePatchFactoryDaybookEntryIdCostEditStep1>>, { done: false }>,
      | "entry"
      | "parsedAmount"
      | "newCurrencyCode"
      | "requestFx"
      | "amountText"
      | "entryId"
      | "companyId"
      | "reason"
      | "userId"
    >,
  tx: DbTransaction,
  containerId: number,
  meta: Record<string, unknown>
) {
  // ── 1. Update the specific source record ────────────────────────────────
  if (sourceType === "BASE_MATERIAL" || entry.txType === "OFFLOAD_RAW_STOCK") {
    // Editing base material cost: derive new ratePerKg from amount / actualKg
    const actualKg = toMoney(container.actualReceivedKg);
    if (actualKg.lessThanOrEqualTo(0)) throw new Error("Container has no received weight");
    const newRate = parsedAmount.dividedBy(actualKg);
    const ccy = newCurrencyCode || container.currencyCode || "USD";
    await tx
      .update(factoryContainers)
      .set({ ratePerKg: newRate.toFixed(6), currencyCode: ccy, updatedAt: new Date() })
      .where(eq(factoryContainers.id, containerId!));
  } else if (sourceType === "FREIGHT" || entry.txType === "FREIGHT") {
    const ccy =
      newCurrencyCode ||
      (container as { freightCurrencyCode: unknown }).freightCurrencyCode ||
      container.currencyCode ||
      "USD";
    let fx: string;
    if (requestFx) {
      fx = requestFx.toFixed(); // fresh explicit request input — trust it even if it equals 1
    } else {
      const fallbackRaw = container.fxRateToUsdOffload || container.fxRateToUsd;
      const { fxRate: resolvedFx, looksSet } = resolveStoredFxRate(ccy, fallbackRaw, container.fxRateConfirmed);
      if (!looksSet) throw new UnresolvedExchangeRateError(ccy);
      fx = String(resolvedFx);
    }
    await tx
      .update(factoryContainers)
      .set({ freight: amountText, updatedAt: new Date() })
      .where(eq(factoryContainers.id, containerId!));
    // Also update the daybook entry currency if it changed
    if (newCurrencyCode) {
      await tx
        .update(factoryDaybookEntries)
        .set({ currencyCode: ccy, fxRateToUsd: fx })
        .where(eq(factoryDaybookEntries.id, entryId));
    }
  } else if (sourceType === "COMMISSION" || entry.txType === "COMMISSION") {
    const commId = toPositiveInteger(meta.commissionId) ?? entry.referenceId;
    if (commId) {
      await tx
        .update(factoryContainerCommissions)
        .set({ commissionTotal: amountText })
        .where(and(eq(factoryContainerCommissions.id, commId), eq(factoryContainerCommissions.companyId, companyId)));
    }
    // Also sync the commissionAmount summary on the container
    await tx
      .update(factoryContainers)
      .set({ commissionAmount: amountText, updatedAt: new Date() })
      .where(eq(factoryContainers.id, containerId!));
    // Wave 8.4 continuation: and its commission journal FACTORY-COMM-{container}.
    await syncContainerCommissionJournalTx(tx, companyId, containerId!);
  } else if (sourceType === "DUTY" || entry.txType === "DUTY") {
    if (container.dutyStatus !== "CONFIRMED") {
      throw new Error(
        "Duty can only be edited when its status is CONFIRMED. Use the confirm-duty flow for PENDING duty."
      );
    }
    const oldDuty = container.dutyAmount;
    await tx
      .update(factoryContainers)
      .set({ dutyAmount: amountText, updatedAt: new Date() })
      .where(eq(factoryContainers.id, containerId!));
    // Write duty audit log
    await tx.insert(factoryDutyAuditLog).values({
      companyId,
      containerId,
      oldDutyAmount: oldDuty || "0",
      newDutyAmount: amountText,
      oldDutyStatus: "CONFIRMED",
      newDutyStatus: "CONFIRMED",
      notes: `Edited via daybook cost-edit. Reason: ${reason.trim()}`,
      updatedByUserId: String(userId || "system"),
    });
  } else if (sourceType === "CONTAINER_OC") {
    await tx
      .update(factoryContainers)
      .set({ otherCharges: amountText, updatedAt: new Date() })
      .where(eq(factoryContainers.id, containerId!));
  } else if (sourceType === "OFFLOAD_ADDITIONAL" || sourceType === "POST_OFFLOAD_ADDITIONAL") {
    const chargeId = toPositiveInteger(meta.chargeId) ?? null;
    if (!chargeId) throw new Error("Missing chargeId in metaJson — cannot update individual additional charge");
    await tx
      .update(factoryOffloadAdditionalCharges)
      .set({ amount: amountText })
      .where(
        and(eq(factoryOffloadAdditionalCharges.id, chargeId), eq(factoryOffloadAdditionalCharges.companyId, companyId))
      );
  } else {
    // Legacy fallback for entries with no metaJson — infer from txType
    if (entry.txType === "OTHER_CHARGE") {
      await tx
        .update(factoryContainers)
        .set({ otherCharges: amountText, updatedAt: new Date() })
        .where(eq(factoryContainers.id, containerId!));
    }
  }
}
