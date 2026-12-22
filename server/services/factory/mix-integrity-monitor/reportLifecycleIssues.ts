import { codeIsCritical } from "./criticalMixCodes";
// Extracted from ./buildMixMonitorSnapshot.ts
import Decimal from "decimal.js";
import type { Phase6MixLifecycleReport } from "../mix-lifecycle-audit/mixLifecycleAudit";
import type { MixMonitorFinding, MixMonitorSeverity } from "./buildMixMonitorSnapshot";
type AddFinding = (
  domain: string,
  id: number,
  code: string,
  severity: MixMonitorSeverity,
  title: string,
  detail: string,
  entityType: MixMonitorFinding["entityType"],
  entityId: number,
  metric?: MixMonitorFinding["metric"]
) => void;
export function reportLifecycleIssues(lifecycle: Phase6MixLifecycleReport, add: AddFinding) {
  for (const batch of lifecycle.batches) {
    if (batch.deleted) continue;
    for (const issue of batch.issues) {
      const metric = lifecycleMetric(batch, issue);
      add(
        "lifecycle",
        batch.batchId,
        issue.code,
        codeIsCritical.has(issue.code) || issue.severity === "error" ? "critical" : "warning",
        batch.batchCode + " — " + issue.code,
        issue.detail +
          " Recorded: " +
          batch.usedKg +
          " kg used / " +
          batch.totalKg +
          " kg total; no automatic correction.",
        "mix_batch",
        batch.batchId,
        metric
      );
    }
  }
}

function lifecycleMetric(
  batch: Phase6MixLifecycleReport["batches"][number],
  issue: Phase6MixLifecycleReport["batches"][number]["issues"][number]
) {
  let metric: MixMonitorFinding["metric"];
  if (["OVERUSED", "COMPLETED_WITH_REMAINDER", "CLOSED_WITH_REMAINDER"].includes(issue.code)) {
    try {
      const total = new Decimal(batch.totalKg),
        used = new Decimal(batch.usedKg);
      const amount = issue.code === "OVERUSED" ? used.minus(total) : total.minus(used);
      if (amount.gt(0)) metric = { value: amount.toFixed(3), unit: "kg" };
    } catch {
      /* original invalid quantity remains an error with no inferred amount */
    }
  }
  return metric;
}
