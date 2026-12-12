// Extracted from ./historicalMixBatchEvidence.ts
import Decimal from "decimal.js";

export const ZERO = new Decimal(0);

export const KG_TOLERANCE = new Decimal("0.01");

type RawAmount = string | number | null;

type IssueSeverity = "error" | "review" | "informational";

export type HistoricalMixIssueCode =
  | "MISSING_SOURCE"
  | "SOURCE_WEIGHT_INVALID"
  | "SOURCE_VALUE_MATH_MISMATCH"
  | "HEADER_SOURCE_WEIGHT_MISMATCH"
  | "HEADER_SOURCE_COST_MISMATCH"
  | "HEADER_BLENDED_RATE_MISMATCH"
  | "RECORDED_ZERO_COST_SOURCE"
  | "MISSING_SUPPLIER_REFERENCE"
  | "MISSING_CONTAINER_REFERENCE"
  | "MISSING_UPSTREAM_REFERENCE"
  | "CROSS_COMPANY_REFERENCE"
  | "INVENTORY_SUPPLIER_LINK_MISMATCH"
  | "CONTAINER_OFFLOAD_AFTER_BATCH"
  | "UNCLASSIFIED_PRIOR_ADJUSTMENT"
  | "USED_MORE_THAN_RECORDED"
  | "COMPLETED_WITH_REMAINDER"
  | "CURRENT_SUPPLIER_RATE_CHANGED"
  | "CURRENT_SUPPLIER_RATE_MISSING";

export interface HistoricalMixIssue {
  code: HistoricalMixIssueCode;
  severity: IssueSeverity;
  sourceId?: number;
  detail: string;
}

export interface HistoricalMixSourceEvidence {
  sourceId: number;
  supplierId: number | null;
  supplierName: string | null;
  inventorySupplierId: number | null;
  containerId: number | null;
  containerNumber: string | null;
  sourceBatchId: number | null;
  sourceBatchCode: string | null;
  weightKg: string;
  recordedRateUsdPerKg: string;
  recordedTotalUsd: string;
  currentSupplierRateUsdPerKg: string | null;
  priorAdjustmentCount: number;
  unclassifiedPriorAdjustmentCount: number;
  rateProvenance: "RECORDED_SNAPSHOT" | "RECORDED_ZERO" | "NO_SOURCE_RATE";
  issues: HistoricalMixIssue[];
}

export interface HistoricalMixBatchAudit {
  batchId: number;
  batchCode: string;
  batchDate: string | null;
  status: string;
  deleted: boolean;
  recordedWeightKg: string;
  recordedUsedKg: string;
  sourceWeightKg: string;
  recordedTotalUsd: string;
  sourceTotalUsd: string;
  recordedBlendedUsdPerKg: string;
  reconstructedBlendedUsdPerKg: string | null;
  currentRateEstimateUsd: string | null;
  currentRateDifferenceUsd: string | null;
  sourceCount: number;
  classification: "RECONCILED" | "CURRENT_RATE_ONLY" | "EVIDENCE_REVIEW" | "ARITHMETIC_ERROR" | "DELETED_HISTORY";
  issues: HistoricalMixIssue[];
  sources: HistoricalMixSourceEvidence[];
}

export interface HistoricalMixAuditReport {
  companyId: number;
  generatedAt: string;
  readOnly: true;
  historicalCostPolicy: string;
  summary: {
    batches: number;
    activeBatches: number;
    deletedBatches: number;
    sources: number;
    headerMismatchBatches: number;
    sourceLineMismatchBatches: number;
    historicalZeroSourceBatches: number;
    inventoryOwnerReviewBatches: number;
    missingCurrentRateBatches: number;
    currentRateEstimateDifferenceBatches: number;
    currentRateOnlyBatches: number;
    adjustmentEvidenceReviewBatches: number;
    overusedBatches: number;
    arithmeticErrorBatches: number;
    evidenceReviewBatches: number;
    reconciledActiveBatches: number;
  };
  batches: HistoricalMixBatchAudit[];
}

export interface DbBatch {
  id: number;
  batch_code: string;
  status: string;
  batch_date: string | null;
  total_weight_kg: string;
  used_kg: string;
  total_cost: string;
  cost_per_kg: string;
  deleted_at: string | null;
}

export interface DbSource {
  id: number;
  mix_batch_id: number;
  weight_kg: string;
  cost_per_kg: string;
  total_cost: string;
  created_at: string | null;
  supplier_id: number | null;
  inventory_supplier_id: number | null;
  container_id: number | null;
  source_batch_id: number | null;
  supplier_name: string | null;
  supplier_company_id: number | null;
  current_supplier_rate: string | null;
  container_number: string | null;
  container_company_id: number | null;
  container_supplier_id: number | null;
  container_offloaded_at: string | null;
  upstream_company_id: number | null;
  upstream_batch_code: string | null;
}

export interface DbAdjustment {
  supplier_id: number | null;
  date: string | null;
  adjustment_type: string | null;
  cost_per_kg: string | null;
  valuation_basis: string | null;
}

export function dec(value: RawAmount): Decimal {
  if (value == null || value === "") return ZERO;
  const parsed = new Decimal(value);
  if (!parsed.isFinite()) throw new Error("Non-finite persisted costing value");
  return parsed;
}

export function fixed(value: Decimal, places = 7): string {
  return value.toDecimalPlaces(places, Decimal.ROUND_HALF_UP).toFixed(places);
}

export function addIssue(
  target: HistoricalMixIssue[],
  code: HistoricalMixIssueCode,
  severity: IssueSeverity,
  detail: string,
  sourceId?: number
): void {
  target.push({ code, severity, detail, ...(sourceId === undefined ? {} : { sourceId }) });
}

export function datePrefix(value: string | null): string | null {
  return value ? value.slice(0, 10) : null;
}

export const issueHas = (batch: HistoricalMixBatchAudit, code: HistoricalMixIssueCode): boolean =>
  batch.issues.some((issue) => issue.code === code);
