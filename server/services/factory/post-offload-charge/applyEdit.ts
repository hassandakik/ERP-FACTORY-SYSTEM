// Extracted from ./apply.ts: the EDIT branch of the post-offload charge mutation.
import { postFactoryVoucherTx } from "../factory-voucher-posting/factoryVoucherPosting";
import { editPostedFactoryVoucherTx } from "../factoryVoucherCorrection";
import Decimal from "decimal.js";
import { toMoney } from "../../../lib/money";
import { eq } from "drizzle-orm";
import { factoryOffloadAdditionalCharges, vouchers, voucherEntries } from "../../../../shared/schema";
import { normFactoryEntry } from "../factoryVoucherEntryAmounts";
import { retireChargeVoucherTx } from "./retireChargeVoucher";
import type { DbTransaction } from "../../../db";
import type { PostOffloadMutationParams } from "./types";
import type { FactoryContainer } from "@shared/schema";
import {
  lockAndUpdatePostOffloadCharge,
  type LoadCostInputsResult,
  type ComputeRemainingFractionResult,
} from "./lockAndUpdatePostOffloadCharge";
import { computePostOffloadChargeNewCost } from "./computePostOffloadChargeNewCost";
import { computePostOffloadChargeDelta } from "./computePostOffloadChargeDelta";
import { cascadePostOffloadChargeSupplierCost } from "./cascadePostOffloadChargeSupplierCost";
import { syncPostOffloadChargeDaybookEntry } from "./syncPostOffloadChargeDaybookEntry";

export async function applyPostOffloadChargeEdit({
  params,
  companyId,
  tx,
  containerId,
  container,
  commissionRecord,
  otherChargeRows,
  userId,
  dFraction,
  supplierRemainingKg,
  supplierLockedRateBefore,
  supplierId,
  txDate,
  dReceivedKg,
  dRemainingKg,
}: {
  params: PostOffloadMutationParams;
  companyId: PostOffloadMutationParams["companyId"];
  tx: DbTransaction;
  containerId: PostOffloadMutationParams["containerId"];
  container: FactoryContainer;
  commissionRecord: LoadCostInputsResult["commissionRecord"];
  otherChargeRows: LoadCostInputsResult["otherChargeRows"];
  userId: PostOffloadMutationParams["userId"];
  dFraction: ComputeRemainingFractionResult["dFraction"];
  supplierRemainingKg: number;
  supplierLockedRateBefore: string | null;
  supplierId: number | null;
  txDate: PostOffloadMutationParams["txDate"];
  dReceivedKg: ComputeRemainingFractionResult["dReceivedKg"];
  dRemainingKg: ComputeRemainingFractionResult["dRemainingKg"];
}) {
  const lockAndUpdatePostOffloadChargeResult = await lockAndUpdatePostOffloadCharge(
    params,
    companyId,
    tx,
    containerId,
    container,
    commissionRecord,
    otherChargeRows,
    userId
  );
  const { chargeId, chargeData, accountingCtx, chargeRow, oldCost } = lockAndUpdatePostOffloadChargeResult;

  const postOffloadChargeNewCost = await computePostOffloadChargeNewCost(
    tx,
    companyId,
    containerId,
    container,
    commissionRecord,
    otherChargeRows
  );
  const { newCost } = postOffloadChargeNewCost;

  const postOffloadChargeDelta = computePostOffloadChargeDelta({ oldCost, newCost });
  const { dFullDelta } = postOffloadChargeDelta;
  const postOffloadChargeSupplierCost = await cascadePostOffloadChargeSupplierCost(
    { dFullDelta, chargeRow, chargeData, newCost },
    dFraction,
    params,
    tx,
    containerId,
    supplierRemainingKg,
    supplierLockedRateBefore,
    supplierId,
    companyId
  );
  const { dSupplierDelta, isLegacyUnknownBaseline, cascadeResult, dAuthKg, supplierValueBeforeUsd } =
    postOffloadChargeSupplierCost;

  const postOffloadChargeDaybookEntry = await syncPostOffloadChargeDaybookEntry(
    { chargeRow, chargeData, chargeId },
    supplierId,
    tx,
    companyId,
    txDate,
    container,
    containerId
  );
  const { supplierLockedRateAfter, newDaybookEntryId } = postOffloadChargeDaybookEntry;
  // ── Update voucher in-place ─────────────────────────────────────────────
  let newVoucherId: number | null = chargeRow.voucherId;
  const needsAccounting = !!(chargeData.ledgerAccountId || chargeData.supplierId);
  if (chargeRow.voucherId) {
    if (!needsAccounting) {
      // Remove accounting: retire the voucher (phase 22 C: was an unaudited
      // soft delete that kept its number and posting identity).
      await retireChargeVoucherTx(tx, chargeRow.voucherId, "post-offload-charge-accounting-removed");
      newVoucherId = null;
    } else {
      // Update existing voucher header + recreate entries — an audited
      // open-period edit (phase 22 C, G4/PE9); refused (409, reverse and
      // re-post) in a closed period.
      const { chargesPayableAcctId } = accountingCtx || { chargesPayableAcctId: 0 };
      const editedVoucherId = chargeRow.voucherId;
      const [voucherOwner] = await tx
        .select({ companyId: vouchers.companyId })
        .from(vouchers)
        .where(eq(vouchers.id, editedVoucherId));
      const buildEditPostedFactoryVoucherTxInput = () => ({
        companyId: voucherOwner?.companyId ?? companyId,
        voucherIds: [editedVoucherId],
        reason: "post-offload-charge-edit",
        actor: { userId: params.userId ?? null },
        newVoucherDate: txDate,
      });
      await editPostedFactoryVoucherTx(
        tx,
        buildEditPostedFactoryVoucherTxInput(),
        async () => {
          const lines = [
            {
              ledgerAccountId: chargesPayableAcctId,
              ...normFactoryEntry(chargeData.currencyCode, String(chargeData.amount), "0", chargeData.fxRateToUsd),
              narration: `${chargeData.description} payable — container ${container.containerNumber}`,
            },
            ...(chargeData.ledgerAccountId
              ? [
                  {
                    ledgerAccountId: chargeData.ledgerAccountId,
                    ...normFactoryEntry(
                      chargeData.currencyCode,
                      "0",
                      String(chargeData.amount),
                      chargeData.fxRateToUsd
                    ),
                    narration: `${chargeData.description} — container ${container.containerNumber}`,
                  },
                ]
              : chargeData.supplierId
                ? [
                    {
                      factorySupplierId: chargeData.supplierId,
                      ...normFactoryEntry(
                        chargeData.currencyCode,
                        "0",
                        String(chargeData.amount),
                        chargeData.fxRateToUsd
                      ),
                      narration: `${chargeData.description} — container ${container.containerNumber}`,
                    },
                  ]
                : []),
          ];
          await tx
            .update(vouchers)
            .set({
              voucherDate: txDate,
              description: `${chargeData.description} (post-offload) — container ${container.containerNumber}`,
              totalAmount: String(chargeData.amount),
              currency: chargeData.currencyCode,
              exchangeRate: String(chargeData.fxRateToUsd),
            })
            .where(eq(vouchers.id, editedVoucherId));
          // Delete and recreate entries
          await tx.delete(voucherEntries).where(eq(voucherEntries.voucherId, editedVoucherId));
          await tx.insert(voucherEntries).values(lines.map((line) => ({ voucherId: editedVoucherId, ...line })));
        }
      );
    }
  } else if (needsAccounting && accountingCtx && accountingCtx.chargesPayableAcctId > 0) {
    // Create a new voucher for this charge that previously had none
    const { voucherCompanyId, chargesPayableAcctId } = accountingCtx;
    const { voucher: voucherRow } = await postFactoryVoucherTx(tx, {
      companyId: voucherCompanyId,
      voucherNumber: (generation) => `FACTORY-POC-${containerId}-${chargeId}-${generation}`,
      voucherDate: txDate,
      description: `${chargeData.description} (post-offload) — container ${container.containerNumber}`,
      currency: chargeData.currencyCode,
      fxRateToUsd: String(chargeData.fxRateToUsd),
      source: {
        sourceType: "factory-post-offload-charge",
        sourceId: `${companyId}:${containerId}:${chargeId}`,
        phase: "voucher",
      },
      actor: { userId: params.userId ?? null },
      lines: [
        {
          ledgerAccountId: chargesPayableAcctId,
          debit: String(chargeData.amount),
          narration: `${chargeData.description} payable — container ${container.containerNumber}`,
        },
        chargeData.ledgerAccountId
          ? {
              ledgerAccountId: chargeData.ledgerAccountId,
              credit: String(chargeData.amount),
              narration: `${chargeData.description} — container ${container.containerNumber}`,
            }
          : {
              factorySupplierId: chargeData.supplierId,
              credit: String(chargeData.amount),
              narration: `${chargeData.description} — container ${container.containerNumber}`,
            },
      ],
    });
    newVoucherId = voucherRow.id;
  }
  // Save snapshots on the charge row
  const buildSetInput = () => ({
    daybookEntryId: newDaybookEntryId,
    voucherId: newVoucherId,
    supplierLockedRateBefore: isLegacyUnknownBaseline
      ? String(params.legacyBaselineRate)
      : chargeRow.supplierLockedRateBefore,
    supplierLockedRateAfter,
    supplierRemainingKgAtApply: dAuthKg.toFixed(3),
    fullContainerValueDeltaUsd: dFullDelta.toFixed(6),
    supplierInventoryValueDeltaUsd: dSupplierDelta.toFixed(6),
    remainingFractionAtApply: dFraction.toFixed(8),
    updatedByUserId: userId || null,
    // version was already bumped in the data update above
  });
  await tx
    .update(factoryOffloadAdditionalCharges)
    .set(buildSetInput())
    .where(eq(factoryOffloadAdditionalCharges.id, chargeId));

  const supplierValueAfterUsd = supplierLockedRateAfter
    ? new Decimal(supplierLockedRateAfter).times(dAuthKg).toFixed(6)
    : null;

  return {
    chargeId,
    action: "EDIT",
    oldContainerCostPerKgUsd: toMoney(container.ratePerKgUsd).toNumber(),
    newContainerCostPerKgUsd: newCost.costPerKgUsd,
    supplierLockedRateBefore,
    supplierLockedRateAfter,
    supplierRemainingKg,
    containerReceivedKg: dReceivedKg.toNumber(),
    containerRemainingKg: dRemainingKg.toNumber(),
    remainingFraction: dFraction.toFixed(8),
    fullContainerValueDeltaUsd: dFullDelta.toFixed(6),
    supplierInventoryValueDeltaUsd: dSupplierDelta.toFixed(6),
    supplierValueBeforeUsd,
    supplierValueAfterUsd,
    cascadeResult,
  };
}
