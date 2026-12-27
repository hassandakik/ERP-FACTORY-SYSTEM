// Extracted from ./update.ts to keep that module under the source-size cap.
import type { Request } from "express";
import { logAudit } from "../../../services/helpers/auditHelpers";
import { getClientDate } from "../../../lib/dateUtils";
import { db } from "../../../db";
import { writeDaybookEntry } from "../../../services/factory/helpers/factoryRecordHelpers";
import { factoryDaybookEntries, factoryMixBatches, factoryMixBatchSources } from "@shared/schema";
import { and, eq } from "drizzle-orm";
import { recordFactoryStockValueEventTx } from "../../../services/factory/factoryStockValueEvents";
import { toMoney } from "../../../lib/money";
import { MixEditRequestError } from "../../../services/factory/mixBatchEditRequest";
import { prepareMixBatchUpdate } from "./prepareMixBatchUpdate";
import { mixMetadataPatch } from "../../../services/factory/mix-batches/prepareMixBatchUpdate";
import { reverseMixBatchSourcesTx } from "./reverseMixBatchSourcesTx";
import { applyMixBatchSourcesTx } from "./applyMixBatchSourcesTx";
import { getSessionUserId } from "../../../lib/requestContext";

export async function applyMixBatchUpdateTx(
  {
    ZERO,
    batchDate,
    companyId,
    id,
    name,
    notes,
    reason,
    sourceInputs,
    weightOf,
  }: Pick<
    Extract<Awaited<ReturnType<typeof prepareMixBatchUpdate>>, { done: false }>,
    "ZERO" | "batchDate" | "companyId" | "id" | "name" | "notes" | "reason" | "sourceInputs" | "weightOf"
  >,
  req: Request
) {
  // Full source edit: reverse old consumption, apply new atomically.
  const result = await db.transaction(async (tx) => {
    const sourceReversal = await reverseMixBatchSourcesTx(tx, { id, companyId, sourceInputs, reason, batchDate, req });
    const { batch, oldSources, batchBefore, review, oldPriceDelta } = sourceReversal;

    const sourceApplication = await applyMixBatchSourcesTx(sourceInputs, weightOf, tx, companyId, ZERO);
    const { mixCost, sourceRecords } = sourceApplication;

    const settled = await mixCost.settle(tx, companyId, batchDate || batch.batchDate || getClientDate(req));
    // A supplier's locked rate could have changed between the in-transaction
    // review and this final valuation. Refuse rather than silently apply a
    // different USD amount than the operator explicitly reviewed.
    if (
      review.estimatedTotalCost === null ||
      toMoney(review.estimatedTotalCost).minus(settled.totalCost).abs().gt("0.0001")
    ) {
      throw new MixEditRequestError(
        "Source rates changed during the edit. Review the proposal again.",
        "MIX_EDIT_REVIEW_STALE",
        409
      );
    }

    // ── 5. Update batch totals ──
    const batchUpdates: Partial<typeof factoryMixBatches.$inferInsert> = {
      totalWeightKg: settled.totalWeight.toDecimalPlaces(3).toFixed(3),
      costPerKg: settled.costPerKg.toFixed(7),
      totalCost: settled.totalCost.toFixed(7),
      updatedAt: new Date(),
      ...mixMetadataPatch(name, notes, batchDate),
    };

    const [updated] = await tx
      .update(factoryMixBatches)
      .set(batchUpdates)
      .where(and(eq(factoryMixBatches.id, id), eq(factoryMixBatches.companyId, companyId)))
      .returning();

    // ── 6. Insert new source records ──
    for (const sr of sourceRecords) {
      await tx.insert(factoryMixBatchSources).values(mixSourceRow(id, sr));
    }

    await recordFactoryStockValueEventTx(tx, {
      companyId,
      kind: "MATERIAL_PRICE",
      amount: mixCost.materialPriceDelta.minus(oldPriceDelta),
      sourceType: "factory-mix-batch-edit",
      sourceId: id,
    });
    const edited = updated;
    const resolveChanges = () => ({
      ...(name !== undefined ? { name: { old: batchBefore.name ?? null, new: name?.trim() || null } } : {}),
      ...(notes !== undefined ? { notes: { old: batchBefore.notes ?? null, new: notes?.trim() || null } } : {}),
      totalWeightKg: {
        old: toMoney(batchBefore.totalWeightKg).toFixed(3),
        new: toMoney(edited.totalWeightKg).toFixed(3),
      },
      totalCost: {
        old: toMoney(batchBefore.totalCost).toFixed(7),
        new: toMoney(edited.totalCost).toFixed(7),
      },
      sourceEdit: {
        old: oldSources.map((s) => ({
          sourceId: s.id,
          supplierId: s.supplierId,
          containerId: s.containerId,
          sourceBatchId: s.sourceBatchId,
          weightKg: s.weightKg,
          costPerKg: s.costPerKg,
          totalCost: s.totalCost,
        })),
        new: {
          reason,
          reviewHash: review.reviewHash,
          newSupplierSources: sourceInputs.supplierSources,
          newBatchSources: sourceInputs.batchSources,
        },
      },
    });
    await logAudit(
      {
        userId: getSessionUserId(req),
        username: req.session.username || getSessionUserId(req),
        companyId,
        action: "update",
        tableName: "factory_mix_batches",
        recordId: edited.id,
        recordIdentifier: edited.batchCode + (edited.name ? ` – ${edited.name}` : ""),
        changes: resolveChanges(),
      },
      tx
    );
    // Keep the existing daybook reference in the SAME transaction as
    // source, quantity, valuation and audit updates. This does not create
    // an extra accounting voucher; failure rolls back the whole edit.
    await tx
      .delete(factoryDaybookEntries)
      .where(
        and(
          eq(factoryDaybookEntries.companyId, companyId),
          eq(factoryDaybookEntries.txType, "MIX_BATCH_CREATED"),
          eq(factoryDaybookEntries.referenceId, id)
        )
      );
    const mbTxDate = batchDate || edited.batchDate || getClientDate(req);
    await writeDaybookEntry(tx, {
      companyId,
      txDate: mbTxDate,
      txType: "MIX_BATCH_CREATED",
      referenceId: edited.id,
      referenceTable: "factory_mix_batches",
      description: `Mix batch edited: ${edited.batchCode}${edited.name ? ` – ${edited.name}` : ""} (${toMoney(edited.totalWeightKg).toFixed(1)} kg)`,
      amountCurrency: toMoney(edited.totalCost).toNumber(),
      amountUsd: toMoney(edited.totalCost).toNumber(),
    });
    return edited;
  });
  return { result };
}

type AppliedSource = Awaited<ReturnType<typeof applyMixBatchSourcesTx>>["sourceRecords"][number];

function sourceKind(sr: AppliedSource) {
  if (sr.sourceBatchId) return "BATCH";
  if (!sr.supplierId) return "CONTAINER_DIRECT";
  return sr.containerId ? "SUPPLIER_FIFO" : "SUPPLIER";
}

function mixSourceRow(id: number, sr: AppliedSource): typeof factoryMixBatchSources.$inferInsert {
  return {
    mixBatchId: id,
    containerId: sr.containerId || null,
    supplierId: sr.supplierId || null,
    sourceBatchId: sr.sourceBatchId || null,
    sourceType: sourceKind(sr),
    sourceId: sr.supplierId || sr.containerId || sr.sourceBatchId || null,
    weightKg: sr.weightKg,
    quantityKg: sr.weightKg,
    costPerKg: sr.costPerKg,
    totalCost: sr.totalCost,
    // V7: explicit inventory ownership. supplierId here is always the container's
    // supplier (populated from ctnSupplierId2 for container sources), so this
    // expression correctly identifies the inventory owner for all source types.
    inventorySupplierId: sr.sourceBatchId != null ? null : (sr.supplierId ?? null),
  };
}
