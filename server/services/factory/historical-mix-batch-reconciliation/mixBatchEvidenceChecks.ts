import { datedOnOrBefore } from "./historicalMixBatchEvidenceDates";
import {
  dec,
  addIssue,
  datePrefix,
  type HistoricalMixIssue,
  type HistoricalMixBatchAudit,
  type DbBatch,
  type DbSource,
  type DbAdjustment,
} from "./historicalMixBatchEvidenceHelpers";

export function summarizeEvidence(issues: HistoricalMixIssue[], deleted: boolean) {
  const errors = issues.some((item) => item.severity === "error");
  const reviews = issues.some((item) => item.severity === "review");
  const rateOnly =
    issues.length > 0 &&
    issues.every(
      (item) =>
        item.code === "CURRENT_SUPPLIER_RATE_CHANGED" ||
        item.code === "CURRENT_SUPPLIER_RATE_MISSING" ||
        item.code === "COMPLETED_WITH_REMAINDER"
    );
  const classification: HistoricalMixBatchAudit["classification"] = deleted
    ? "DELETED_HISTORY"
    : errors
      ? "ARITHMETIC_ERROR"
      : reviews
        ? "EVIDENCE_REVIEW"
        : rateOnly
          ? "CURRENT_RATE_ONLY"
          : "RECONCILED";
  return classification;
}

export function resolveBatchDate(
  batch: DbBatch,
  source: DbSource,
  local: HistoricalMixIssue[],
  adjustmentBySupplier: Map<number, DbAdjustment[]>
) {
  const businessDate = datePrefix(batch.batch_date);
  const offloadDate = datePrefix(source.container_offloaded_at);
  if (businessDate && offloadDate && offloadDate > businessDate) {
    addIssue(
      local,
      "CONTAINER_OFFLOAD_AFTER_BATCH",
      "review",
      "The referenced container offload is dated after the mix batch; verify the source timeline.",
      source.id
    );
  }
  const priorAdjustments =
    source.supplier_id == null || businessDate == null
      ? []
      : (adjustmentBySupplier.get(source.supplier_id) ?? []).filter((adj) => datedOnOrBefore(adj.date, businessDate));
  const unclassified = priorAdjustments.filter(
    (adj) =>
      String(adj.adjustment_type ?? "").toUpperCase() === "ADD" && dec(adj.cost_per_kg).gt(0) && !adj.valuation_basis
  );
  if (unclassified.length) {
    addIssue(
      local,
      "UNCLASSIFIED_PRIOR_ADJUSTMENT",
      "review",
      "A prior valued raw-material adjustment lacks its historical valuation basis.",
      source.id
    );
  }
  // Treat the original source rate as the snapshot. Today's supplier rate
  // is never used to assert what this source originally cost.
  const isSupplierPriced = source.supplier_id !== null && source.source_batch_id === null;
  const currentRate = source.current_supplier_rate == null ? null : dec(source.current_supplier_rate);
  return { priorAdjustments, unclassified, isSupplierPriced, currentRate };
}

export function checkSourceBatch(source: DbSource, local: HistoricalMixIssue[], companyId: number) {
  if (source.source_batch_id !== null && source.upstream_company_id === null) {
    addIssue(local, "MISSING_UPSTREAM_REFERENCE", "review", "Upstream batch reference is missing.", source.id);
  } else if (source.upstream_company_id !== null && source.upstream_company_id !== companyId) {
    addIssue(local, "CROSS_COMPANY_REFERENCE", "error", "Upstream batch belongs to a different company.", source.id);
  }
  if (
    source.container_id !== null &&
    source.container_company_id === companyId &&
    source.inventory_supplier_id !== source.container_supplier_id
  ) {
    addIssue(
      local,
      "INVENTORY_SUPPLIER_LINK_MISMATCH",
      "review",
      "Inventory ownership differs from the source container's supplier; review attribution, not the historical rate.",
      source.id
    );
  }
}

export function checkSourceSupplier(source: DbSource, local: HistoricalMixIssue[], companyId: number) {
  if (source.supplier_id !== null && source.supplier_company_id == null) {
    addIssue(
      local,
      "MISSING_SUPPLIER_REFERENCE",
      "review",
      "Historical supplier reference cannot be resolved in the database.",
      source.id
    );
  } else if (source.supplier_company_id !== null && source.supplier_company_id !== companyId) {
    addIssue(local, "CROSS_COMPANY_REFERENCE", "error", "Supplier belongs to a different company.", source.id);
  }
  if (source.container_id !== null && source.container_company_id === null) {
    addIssue(local, "MISSING_CONTAINER_REFERENCE", "review", "Source container reference is missing.", source.id);
  } else if (source.container_company_id !== null && source.container_company_id !== companyId) {
    addIssue(local, "CROSS_COMPANY_REFERENCE", "error", "Source container belongs to a different company.", source.id);
  }
}

export function indexSupplierAdjustments(
  adjustments: readonly DbAdjustment[],
  sources: readonly DbSource[],
  issues: HistoricalMixIssue[]
) {
  const adjustmentBySupplier = new Map<number, DbAdjustment[]>();
  for (const adjustment of adjustments) {
    if (adjustment.supplier_id == null) continue;
    const existing = adjustmentBySupplier.get(adjustment.supplier_id) ?? [];
    existing.push(adjustment);
    adjustmentBySupplier.set(adjustment.supplier_id, existing);
  }
  if (!sources.length) {
    addIssue(issues, "MISSING_SOURCE", "error", "No saved source rows were found for this batch.");
  }
  return adjustmentBySupplier;
}
