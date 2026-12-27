// Extracted from ./rawStockReverseOffloadRoute.ts to keep that module under the source-size cap.
import type { Request } from "express";
import { and, eq } from "drizzle-orm";
import { factoryContainers, factoryMixBatchSources, factoryOffloadAdditionalCharges } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { logAudit } from "../../../services/helpers/auditHelpers";
import { logger } from "../../../lib/logger";
import { getClientDate } from "../../../lib/dateUtils";
import { postFactoryVoucherTx } from "../../../services/factory/factory-voucher-posting/factoryVoucherPosting";
import { toMoney } from "../../../lib/money";
import { factoryDocumentRate } from "../../../services/factory/factoryDocumentFxRate";
import { restoreRetiredPreOffloadFreightTx } from "../../../services/factory/reverseOffloadFreight";
import { syncContainerCommissionJournalTx } from "../../../services/factory/containerCommissionJournal";
import { sessionRetirementActor } from "../../../services/accounting/voucher-retirement/voucherRetirement";
import {
  REVERSAL_SUCCESS_MESSAGE,
  validateReverseOffloadRequest,
  type ReverseOffloadOutcome,
} from "./findConsumingMixBatchCodes";
import { reverseOffloadAccountingTx } from "./reverseOffloadAccountingTx";
import { getSessionUserId } from "../../../lib/requestContext";

export function createReverseOffload(
  {
    companyId,
    containerId,
  }: Pick<
    Extract<Awaited<ReturnType<typeof validateReverseOffloadRequest>>, { done: false }>,
    "companyId" | "containerId"
  >,
  req: Request
) {
  return reverseOffloadForActor(
    { companyId, containerId },
    {
      userId: getSessionUserId(req),
      username: req.session.username || getSessionUserId(req),
      today: getClientDate(req),
    },
    sessionRetirementActor(req)
  );
}
async function auditReversalTx(
  tx: DbTransaction,
  operator: { userId: string; username: string },
  companyId: number,
  containerId: number
) {
  await logAudit(
    {
      userId: operator.userId,
      username: operator.username,
      companyId,
      action: "reverse",
      tableName: "production_raw_stock",
      recordId: containerId,
      recordIdentifier: `Container #${containerId} offload reversed`,
      changes: null,
    },
    tx
  );
}

export function reverseOffloadForActor(
  { companyId, containerId }: { companyId: number; containerId: number },
  operator: { userId: string; username: string; today: string },
  retirementActor: ReturnType<typeof sessionRetirementActor>
) {
  const reverseOffload = async (tx: DbTransaction, _identity: string): Promise<ReverseOffloadOutcome> => {
    const reversedOffload = await reverseOffloadAccountingTx(tx, containerId, companyId, retirementActor);
    const { container } = reversedOffload;
    await tx
      .delete(factoryOffloadAdditionalCharges)
      .where(
        and(
          eq(factoryOffloadAdditionalCharges.companyId, companyId),
          eq(factoryOffloadAdditionalCharges.containerId, containerId)
        )
      );
    // Remove mix-batch source links created during offload for this container
    await tx.delete(factoryMixBatchSources).where(eq(factoryMixBatchSources.containerId, containerId));

    // 6. Restore pre-offload charges and reset container to RECEIVED status.
    //    If a pre-offload snapshot exists (set during offload), restore those values
    //    so that charges entered at container-creation time are preserved.
    //    If no snapshot exists (container was offloaded before this logic was added),
    //    fall back to zeroing out the charges (legacy behaviour).
    const preFreight = container.preOffloadFreight;
    const hasSnapshot = preFreight !== null && preFreight !== undefined;
    const restoredFreight = hasSnapshot ? String(preFreight || "0") : "0";
    const restoredFreightAccountId = hasSnapshot ? container.preOffloadFreightAccountId || null : null;
    const restoredFreightSupplierId = hasSnapshot ? container.preOffloadFreightSupplierId || null : null;
    const resolveFreightCurrency = () =>
      hasSnapshot
        ? container.preOffloadFreightCurrencyCode || container.currencyCode || "USD"
        : container.currencyCode || "USD";
    const restoredFreightCurrencyCode = resolveFreightCurrency();
    const restoredOtherCharges = hasSnapshot ? String(container.preOffloadOtherCharges || "0") : "0";
    const resolveChargeAccount = () => (hasSnapshot ? container.preOffloadOtherChargesAccountId || null : null);
    const restoredOtherChargesAccountId = resolveChargeAccount();
    const resolveChargeSupplier = () => (hasSnapshot ? container.preOffloadOtherChargesSupplierId || null : null);
    const restoredOtherChargesSupplierId = resolveChargeSupplier();

    // Re-post the original creation-time FACTORY-FREIGHT voucher if one existed
    // before offload. The number matches the one factory container creation
    // posts (`FACTORY-FREIGHT-{containerId}`) rather than carrying a timestamp:
    // this is the same voucher being restored, so it keeps one identity that the
    // next offload's cleanup can find exactly.
    const restoredFreightAmt = toMoney(restoredFreight || "0").toNumber();
    // A voucher with only a debit leg is an unbalanced posting: it inflates one
    // side of the ledger and reports as VOUCHER_NOT_BALANCED in the convergence
    // reconciliation. The freight credit has to land on somebody — the paying
    // supplier, or the company's own account when it paid the freight itself —
    // so resolve the counterparty first and only post when both legs exist.
    const restoredFreightCreditSupplierId = restoredFreightSupplierId ?? null;
    const restoredFreightCreditAccountId = Number(container.freightOwnAccountId ?? NaN);
    const hasRestoredFreightCreditLedger = Number.isInteger(restoredFreightCreditAccountId);
    // Wave 17 (D): the pre-offload freight voucher the offload retired is
    // restored exactly as it was posted (same lines, legacy-shaped or not;
    // nothing is converted). Only when there is none (an offload before wave
    // 16 A hard-deleted it) is a new voucher posted below, normalized.
    const restoredOriginalFreightId =
      restoredFreightAmt > 0 && restoredFreightAccountId
        ? await restoreRetiredPreOffloadFreightTx(tx, {
            companyId,
            containerId,
            currency: restoredFreightCurrencyCode,
            amount: restoredFreight,
            freightAccountId: restoredFreightAccountId,
            actor: retirementActor,
          })
        : null;
    const restoreFreight = async () => {
      if (restoredOriginalFreightId !== null) {
        // Restored as posted; nothing to post.
      } else if (
        restoredFreightAmt > 0 &&
        restoredFreightAccountId &&
        (restoredFreightCreditSupplierId !== null || hasRestoredFreightCreditLedger)
      ) {
        const restoredFreightVoucherNum = `FACTORY-FREIGHT-${containerId}`;
        const restoredFreightDate = container.arrivalDate || operator.today;
        // A new posting of a non-USD document: the container's own rate when it
        // is in that currency and set, and a confirmed factory rate on or before
        // the date must exist (409 FACTORY_FX_RATE_REQUIRED otherwise). It used
        // to fall back to the legacy shape at the container's rate or 1.
        const restoredFreightRate = (
          await factoryDocumentRate(
            tx,
            companyId,
            restoredFreightCurrencyCode,
            String(restoredFreightDate).slice(0, 10),
            restoredFreightCurrencyCode === (container.currencyCode || "USD")
              ? { rate: container.fxRateToUsd, confirmed: container.fxRateConfirmed }
              : undefined
          )
        ).rate;
        // Phase 22 (C): through the engine with the container's freight posting
        // identity (the create route's), Dr Freight Expense / Cr the supplier when
        // pre-offload freight was supplier-paid, else the own account (never
        // container.supplierId — that would debit the material supplier).
        const buildReversalLines = () => [
          {
            ledgerAccountId: restoredFreightAccountId,
            debit: restoredFreight,
            narration: `Freight expense - container ${container.containerNumber}`,
          },
          restoredFreightCreditSupplierId !== null
            ? {
                factorySupplierId: restoredFreightCreditSupplierId,
                credit: restoredFreight,
                narration: `Freight payable to supplier - container ${container.containerNumber}`,
              }
            : {
                ledgerAccountId: restoredFreightCreditAccountId,
                credit: restoredFreight,
                narration: `Freight paid via own account - container ${container.containerNumber}`,
              },
        ];
        await postFactoryVoucherTx(tx, {
          companyId,
          voucherNumber: restoredFreightVoucherNum,
          voucherDate: restoredFreightDate,
          description: `Freight on container ${container.containerNumber}`,
          currency: restoredFreightCurrencyCode,
          fxRateToUsd: restoredFreightRate,
          source: { sourceType: "factory-container-freight", sourceId: containerId, phase: "freight" },
          lines: buildReversalLines(),
        });
      } else if (restoredFreightAmt > 0 && restoredFreightAccountId) {
        // The freight itself is still restored onto the container in step 10, so
        // no amount is lost — but with no counterparty to credit there is no
        // balanced voucher to post. Recorded rather than silently half-booked.
        logger.warn("reverse-offload skipped a freight voucher with no credit leg", {
          module: "factoryRawStock",
          action: "reverseOffload",
          companyId,
          containerId,
          freightAmount: restoredFreightAmt,
          freightAccountId: restoredFreightAccountId,
          freightSupplierId: restoredFreightSupplierId,
          freightOwnAccountId: container.freightOwnAccountId,
        });
      }
    };
    await restoreFreight();

    // Restore pre-offload commission snapshot (if one was saved)
    const preCommAmt = container.preOffloadCommissionAmount;
    const hasCommSnapshot = preCommAmt !== null && preCommAmt !== undefined;
    const restoreCommission = async () => {
      const restoredCommissionAmount = hasCommSnapshot ? String(preCommAmt || "0") : "0";
      const restoredCommissionCurrencyCode = hasCommSnapshot
        ? container.preOffloadCommissionCurrencyCode || "USD"
        : "USD";
      const restoredCommissionAccountId = hasCommSnapshot ? container.preOffloadCommissionAccountId || null : null;
      const restoredCommissionSupplierId = hasCommSnapshot ? container.preOffloadCommissionSupplierId || null : null;
      const restoredCommissionNotes = hasCommSnapshot ? container.preOffloadCommissionNotes || null : null;

      // Restore pre-offload status (fallback to "ARRIVED" for legacy containers without snapshot)
      const restoredStatus = container.preOffloadStatus || "ARRIVED";

      await tx
        .update(factoryContainers)
        .set({
          status: restoredStatus,
          actualReceivedKg: null,
          differenceKg: null,
          declaredKg: null,
          // Restore pre-offload freight (or zero if no snapshot)
          freight: restoredFreight,
          freightCurrencyCode: restoredFreightCurrencyCode,
          freightAccountId: restoredFreightAccountId,
          freightSupplierId: restoredFreightSupplierId,
          // Restore pre-offload other charges (or zero if no snapshot)
          otherCharges: restoredOtherCharges,
          otherChargesAccountId: restoredOtherChargesAccountId,
          otherChargesSupplierId: restoredOtherChargesSupplierId,
          // Restore pre-offload commission
          commissionAmount: restoredCommissionAmount,
          commissionCurrencyCode: restoredCommissionCurrencyCode,
          commissionAccountId: restoredCommissionAccountId,
          commissionSupplierId: restoredCommissionSupplierId,
          commissionNotes: restoredCommissionNotes,
          // Clear duty (always offload-specific)
          dutyAmount: null,
          dutyAccountId: null,
          dutyStatus: "NONE",
          dutyNotes: null,
          // Clear computed financials
          finalPayableAmount: null,
          finalPayableAmountUsd: null,
          ratePerKgUsd: null,
          fxRateToUsdOffload: null,
          fxRateDateOffload: null,
          // Clear the pre-offload snapshot columns
          preOffloadFreight: null,
          preOffloadFreightCurrencyCode: null,
          preOffloadFreightAccountId: null,
          preOffloadFreightSupplierId: null,
          preOffloadOtherCharges: null,
          preOffloadOtherChargesAccountId: null,
          preOffloadOtherChargesSupplierId: null,
          preOffloadStatus: null,
          preOffloadCommissionAmount: null,
          preOffloadCommissionCurrencyCode: null,
          preOffloadCommissionAccountId: null,
          preOffloadCommissionSupplierId: null,
          preOffloadCommissionNotes: null,
          updatedAt: new Date(),
        })
        .where(eq(factoryContainers.id, containerId));
      // Wave 8.4 continuation: the commission journal follows the commission just written.
      await syncContainerCommissionJournalTx(tx, companyId, containerId);

      await auditReversalTx(tx, operator, companyId, containerId);
      return { message: REVERSAL_SUCCESS_MESSAGE, containerStatus: container.status };
    };
    return await restoreCommission();
  };
  return { reverseOffload };
}
