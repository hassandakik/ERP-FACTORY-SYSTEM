// Extracted from ./applyMixBatchUpdateTx.ts
import type { Request } from "express";
import { factoryMixBatches, factoryMixBatchSources, factoryRawStock } from "@shared/schema";
import { and, eq, isNull } from "drizzle-orm";
import { containerUsdRate } from "../../../services/factory/bale-cost-basis/baleCostBasis";
import { MoneyDecimal, toMoney } from "../../../lib/money";
import { MixEditRequestError, sameMixEditSources } from "../../../services/factory/mixBatchEditRequest";
import { prepareMixSourceEditReview } from "../../../services/factory/mix-batch-edit-review/mixBatchEditReview";
import { prepareMixBatchUpdate } from "./prepareMixBatchUpdate";
import { CompletedMixBatchSourceEditError } from "../../../services/factory/mix-batches/prepareMixBatchUpdate";
import type { DbTransaction } from "../../../db";
import { changeFactoryRawStockUsedKgTx } from "../../../services/factory/factoryStockState";

export async function reverseMixBatchSourcesTx(
  tx: DbTransaction,
  { id, companyId, sourceInputs, reason, batchDate, req }: BatchReversalInput
) {
  const [batch] = await tx
    .select()
    .from(factoryMixBatches)
    .where(and(eq(factoryMixBatches.id, id), eq(factoryMixBatches.companyId, companyId)))
    .for("update");
  if (!batch) throw new Error("Mix batch not found");
  if (batch.deletedAt) throw new MixEditRequestError("Mix batch not found", "MIX_BATCH_NOT_FOUND", 404);
  // Completed/used batches require the later historical recost phase.
  if (batch.status === "COMPLETED" || batch.status === "CLOSED") {
    throw new CompletedMixBatchSourceEditError();
  }

  const oldSources = await tx
    .select()
    .from(factoryMixBatchSources)
    .where(eq(factoryMixBatchSources.mixBatchId, id))
    .for("update");
  if (sameMixEditSources(oldSources, sourceInputs)) {
    throw new MixEditRequestError("No material changes remain to review.", "MIX_EDIT_ALREADY_UNCHANGED", 409);
  }
  const batchBefore = batch;
  const review = await prepareMixSourceEditReview(tx, {
    companyId,
    batch,
    oldSources,
    proposed: sourceInputs,
    reason,
    opts: {
      forUpdate: true,
      proposedBatchDate: batchDate,
    },
  });
  if (!review.allowed) {
    throw new MixEditRequestError(review.warnings.join(" "), "MIX_EDIT_REVIEW_BLOCKED", 409);
  }
  if (review.reviewHash !== req.body.sourceEditReviewHash) {
    throw new MixEditRequestError(
      "The mix or supplier stock changed since review. Review your changes again.",
      "MIX_EDIT_REVIEW_STALE",
      409
    );
  }
  // ── 1. Reverse all existing sources ──

  // The material price difference the old sources carried, reversed below.
  let oldPriceDelta = new MoneyDecimal(0);
  for (const src of oldSources) {
    if (src.containerId) {
      const landed = await containerUsdRate(tx, companyId, src.containerId);
      const rate = toMoney(src.costPerKg);
      if (landed && rate.gt(0)) {
        oldPriceDelta = oldPriceDelta.plus(toMoney(src.weightKg).times(rate.minus(landed)));
      }
      await restoreRawConsumptionTx(tx, companyId, src.containerId, src.weightKg);
    } else if (src.supplierId && !src.sourceBatchId) {
      // The review only allows a legacy supplier-only source when there
      // are no raw-stock rows at all. Never reverse arbitrary FIFO stock.
    } else if (src.sourceBatchId) {
      await restoreBatchConsumptionTx(tx, companyId, src.sourceBatchId, src.weightKg);
    }
  }

  // ── 2. Delete old source records ──
  await tx.delete(factoryMixBatchSources).where(eq(factoryMixBatchSources.mixBatchId, id));
  return { batch, oldSources, batchBefore, review, oldPriceDelta };
}

async function restoreRawConsumptionTx(tx: DbTransaction, companyId: number, containerId: number, weightKg: string) {
  const [rsRow] = await tx
    .select()
    .from(factoryRawStock)
    .where(
      and(
        eq(factoryRawStock.companyId, companyId),
        eq(factoryRawStock.containerId, containerId),
        isNull(factoryRawStock.deletedAt)
      )
    )
    .for("update");
  if (!rsRow || toMoney(rsRow.usedKg).lessThan(toMoney(weightKg))) {
    throw new MixEditRequestError(
      "Original raw material consumption cannot be reversed safely.",
      "MIX_EDIT_SOURCE_REVERSE_UNSAFE",
      409
    );
  }
  await changeFactoryRawStockUsedKgTx(tx, {
    companyId,
    rawStockId: rsRow.id,
    deltaKg: toMoney(weightKg).negated().toFixed(),
  });
}

async function restoreBatchConsumptionTx(
  tx: DbTransaction,
  companyId: number,
  sourceBatchId: number,
  weightKg: string
) {
  const [srcBatch] = await tx
    .select()
    .from(factoryMixBatches)
    .where(and(eq(factoryMixBatches.id, sourceBatchId), eq(factoryMixBatches.companyId, companyId)))
    .for("update");
  if (!srcBatch || toMoney(srcBatch.usedKg).lessThan(toMoney(weightKg))) {
    throw new MixEditRequestError(
      "Original upstream batch consumption cannot be reversed safely.",
      "MIX_EDIT_SOURCE_REVERSE_UNSAFE",
      409
    );
  }
  await tx
    .update(factoryMixBatches)
    .set({
      usedKg: toMoney(srcBatch.usedKg).minus(weightKg).toFixed(3),
      updatedAt: new Date(),
    })
    .where(and(eq(factoryMixBatches.id, sourceBatchId), eq(factoryMixBatches.companyId, companyId)));
}

type BatchReversalInput = {
  id: Pick<
    Extract<Awaited<ReturnType<typeof prepareMixBatchUpdate>>, { done: false }>,
    "ZERO" | "batchDate" | "companyId" | "id" | "name" | "notes" | "reason" | "sourceInputs" | "weightOf"
  >["id"];
  companyId: Pick<
    Extract<Awaited<ReturnType<typeof prepareMixBatchUpdate>>, { done: false }>,
    "ZERO" | "batchDate" | "companyId" | "id" | "name" | "notes" | "reason" | "sourceInputs" | "weightOf"
  >["companyId"];
  sourceInputs: Pick<
    Extract<Awaited<ReturnType<typeof prepareMixBatchUpdate>>, { done: false }>,
    "ZERO" | "batchDate" | "companyId" | "id" | "name" | "notes" | "reason" | "sourceInputs" | "weightOf"
  >["sourceInputs"];
  reason: Pick<
    Extract<Awaited<ReturnType<typeof prepareMixBatchUpdate>>, { done: false }>,
    "ZERO" | "batchDate" | "companyId" | "id" | "name" | "notes" | "reason" | "sourceInputs" | "weightOf"
  >["reason"];
  batchDate: Pick<
    Extract<Awaited<ReturnType<typeof prepareMixBatchUpdate>>, { done: false }>,
    "ZERO" | "batchDate" | "companyId" | "id" | "name" | "notes" | "reason" | "sourceInputs" | "weightOf"
  >["batchDate"];
  req: Request;
};
