import {
  summarizeEvidence,
  resolveBatchDate,
  checkSourceBatch,
  checkSourceSupplier,
  indexSupplierAdjustments,
} from "./mixBatchEvidenceChecks";
// Extracted from ./historicalMixBatchReconciliation.ts to keep that module under the source-size cap.
/**
 * Phase 3 — evidence-led, read-only historical mix-batch reconciliation.
 *
 * Every number is reconstructed from PERSISTED source rows and batch headers
 * in a single repeatable-read snapshot. A supplier's CURRENT locked cost is
 * comparison metadata, never historical proof or a repair target.
 *
 * This module intentionally contains no UPDATE, INSERT or DELETE operation.
 * Confirmed historical repairs must use the separate reviewed replay system
 * and its downstream bale/GL safeguards (Phases 4–5).
 */
import Decimal from "decimal.js";

import {
  ZERO,
  KG_TOLERANCE,
  dec,
  fixed,
  addIssue,
  datePrefix,
  type HistoricalMixIssue,
  type HistoricalMixSourceEvidence,
  type HistoricalMixBatchAudit,
  type DbBatch,
  type DbSource,
  type DbAdjustment,
} from "./historicalMixBatchEvidenceHelpers";
export {
  dec,
  issueHas,
  type HistoricalMixIssueCode,
  type HistoricalMixIssue,
  type HistoricalMixSourceEvidence,
  type HistoricalMixBatchAudit,
  type HistoricalMixAuditReport,
  type DbBatch,
  type DbSource,
  type DbAdjustment,
} from "./historicalMixBatchEvidenceHelpers";

const USD_TOLERANCE = new Decimal("0.02");
const RATE_TOLERANCE = new Decimal("0.0001");
export const PREVIEW_USD_TOLERANCE = new Decimal("1");

export function classifyHistoricalMixBatch(
  batch: DbBatch,
  sources: readonly DbSource[],
  adjustments: readonly DbAdjustment[],
  companyId: number
): HistoricalMixBatchAudit {
  const deleted = batch.deleted_at !== null;
  const recordedWeight = dec(batch.total_weight_kg);
  const usedKg = dec(batch.used_kg);
  const recordedTotal = dec(batch.total_cost);
  const storedRate = dec(batch.cost_per_kg);
  const issues: HistoricalMixIssue[] = [];
  const recorded: HistoricalMixSourceEvidence[] = [];
  let sourceWeight = ZERO;
  let sourceTotal = ZERO;
  let currentEstimate = ZERO;
  let currentEstimateAvailable = true;
  const adjustmentBySupplier = indexSupplierAdjustments(adjustments, sources, issues);
  const updateIssues = () => {
    for (const source of sources) {
      const weight = dec(source.weight_kg);
      const rate = dec(source.cost_per_kg);
      const total = dec(source.total_cost);
      const local: HistoricalMixIssue[] = [];
      sourceWeight = sourceWeight.plus(weight);
      sourceTotal = sourceTotal.plus(total);
      checkSourceWeight(weight, local, source, rate, total);
      checkSourceSupplier(source, local, companyId);
      checkSourceBatch(source, local, companyId);
      const { priorAdjustments, unclassified, isSupplierPriced, currentRate } = resolveBatchDate(
        batch,
        source,
        local,
        adjustmentBySupplier
      );
      const applySupplierPriced = () => {
        if (isSupplierPriced) {
          if (currentRate === null || currentRate.lte(0)) {
            currentEstimateAvailable = false;
            addIssue(
              local,
              "CURRENT_SUPPLIER_RATE_MISSING",
              "informational",
              "Current supplier rate is missing; this does not invalidate the recorded historical value.",
              source.id
            );
          } else {
            currentEstimate = currentEstimate.plus(weight.times(currentRate));
            if (currentRate.minus(rate).abs().gt(RATE_TOLERANCE)) {
              addIssue(
                local,
                "CURRENT_SUPPLIER_RATE_CHANGED",
                "informational",
                "Current rate differs from recorded source rate. This is NOT proof of incorrect historical cost.",
                source.id
              );
            }
          }
        } else {
          currentEstimate = currentEstimate.plus(total);
        }
      };
      applySupplierPriced();
      issues.push(...local);
      recorded.push({
        sourceId: source.id,
        supplierId: source.supplier_id,
        supplierName: source.supplier_name,
        inventorySupplierId: source.inventory_supplier_id,
        containerId: source.container_id,
        containerNumber: source.container_number,
        sourceBatchId: source.source_batch_id,
        sourceBatchCode: source.upstream_batch_code,
        weightKg: fixed(weight, 3),
        recordedRateUsdPerKg: fixed(rate),
        recordedTotalUsd: fixed(total),
        currentSupplierRateUsdPerKg: currentRate === null ? null : fixed(currentRate),
        priorAdjustmentCount: priorAdjustments.length,
        unclassifiedPriorAdjustmentCount: unclassified.length,
        rateProvenance: rate.lte(0) ? "RECORDED_ZERO" : source.id > 0 ? "RECORDED_SNAPSHOT" : "NO_SOURCE_RATE",
        issues: local,
      });
    }
  };
  updateIssues();
  if (recordedWeight.minus(sourceWeight).abs().gt(KG_TOLERANCE)) {
    addIssue(
      issues,
      "HEADER_SOURCE_WEIGHT_MISMATCH",
      "error",
      "Batch header weight does not equal the sum of its recorded source kg."
    );
  }
  if (recordedTotal.minus(sourceTotal).abs().gt(USD_TOLERANCE)) {
    addIssue(
      issues,
      "HEADER_SOURCE_COST_MISMATCH",
      "error",
      "Batch header total cost does not equal the sum of recorded source USD totals."
    );
  }
  if (recordedWeight.gt(0) && storedRate.minus(recordedTotal.div(recordedWeight)).abs().gt(RATE_TOLERANCE)) {
    addIssue(
      issues,
      "HEADER_BLENDED_RATE_MISMATCH",
      "error",
      "Batch recorded cost per kg differs from its own stored USD total divided by kg."
    );
  }
  if (usedKg.gt(recordedWeight.plus(KG_TOLERANCE))) {
    addIssue(
      issues,
      "USED_MORE_THAN_RECORDED",
      "review",
      "Used kg exceed recorded source kg; quantity lifecycle review is needed."
    );
  }
  if (batch.status === "COMPLETED" && recordedWeight.minus(usedKg).gt(KG_TOLERANCE)) {
    addIssue(
      issues,
      "COMPLETED_WITH_REMAINDER",
      "informational",
      "Completed batch retains unused kg; carry-forward/finalization review belongs to Phase 6."
    );
  }
  const currentDiff = currentEstimateAvailable ? currentEstimate.minus(recordedTotal) : null;
  const classification = summarizeEvidence(issues, deleted);
  return {
    batchId: batch.id,
    batchCode: batch.batch_code,
    batchDate: datePrefix(batch.batch_date),
    status: batch.status,
    deleted,
    recordedWeightKg: fixed(recordedWeight, 3),
    recordedUsedKg: fixed(usedKg, 3),
    sourceWeightKg: fixed(sourceWeight, 3),
    recordedTotalUsd: fixed(recordedTotal),
    sourceTotalUsd: fixed(sourceTotal),
    recordedBlendedUsdPerKg: fixed(storedRate),
    reconstructedBlendedUsdPerKg: sourceWeight.gt(0) ? fixed(sourceTotal.div(sourceWeight)) : null,
    currentRateEstimateUsd: currentEstimateAvailable ? fixed(currentEstimate) : null,
    currentRateDifferenceUsd: currentDiff === null ? null : fixed(currentDiff),
    sourceCount: sources.length,
    classification,
    issues,
    sources: recorded,
  };
}

function checkSourceWeight(
  weight: Decimal,
  local: HistoricalMixIssue[],
  source: DbSource,
  rate: Decimal,
  total: Decimal
) {
  if (weight.lte(0)) {
    addIssue(local, "SOURCE_WEIGHT_INVALID", "error", "Source weight is zero or negative.", source.id);
  }
  if (weight.gt(0) && (rate.lte(0) || total.lte(0))) {
    addIssue(
      local,
      "RECORDED_ZERO_COST_SOURCE",
      "review",
      "Recorded historical value is zero/unvalued; establish dated USD evidence before recosting.",
      source.id
    );
  }
  if (total.minus(weight.times(rate)).abs().gt(USD_TOLERANCE)) {
    addIssue(
      local,
      "SOURCE_VALUE_MATH_MISMATCH",
      "error",
      "Recorded source total differs from recorded kg multiplied by recorded rate.",
      source.id
    );
  }
}
