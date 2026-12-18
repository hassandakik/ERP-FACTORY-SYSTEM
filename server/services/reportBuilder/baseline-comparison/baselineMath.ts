import Decimal from "decimal.js";
import type {
  BaselineComparisonCommand,
  BaselineComparisonResult,
  BaselineCheckResult,
} from "@shared/reportBuilder/baselineCommands";
import { createHash } from "node:crypto";
import { readBaselineCells, baselineCell } from "./baselineWorkbook";
import { defined } from "@shared/defined";
const artifactDigest = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const D = Decimal.clone({ precision: 100 });
export function compareBaselineWorkbooks(
  command: BaselineComparisonCommand,
  original: Buffer,
  generated: Buffer
): BaselineComparisonResult {
  const source = readBaselineCells(
    original,
    command.checks.map((c) => c.original)
  );
  const target = readBaselineCells(
    generated,
    command.checks.map((c) => c.generated)
  );
  const counts = { match: 0, difference: 0, unavailable: 0 };
  const checks: BaselineCheckResult[] = command.checks.map((check) => {
    const a = baselineCell(source, check.original),
      b = baselineCell(target, check.generated);
    const difference =
      a.state === "numeric" && b.state === "numeric" && !b.formula
        ? new D(defined(b.value, "generated numeric value")).minus(defined(a.value, "original numeric value"))
        : null;
    const state = difference === null ? "unavailable" : difference.abs().lte(check.tolerance) ? "match" : "difference";
    counts[state]++;
    return {
      key: check.key,
      state,
      unit: check.unit,
      tolerance: check.tolerance,
      originalState: a.state,
      generatedState: b.state,
      originalWasFormula: a.formula,
      originalValue: a.value,
      generatedValue: b.value,
      difference: difference?.toFixed() ?? null,
    };
  });
  return {
    runId: command.runId,
    originalSha256: artifactDigest(original),
    artifactSha256: artifactDigest(generated),
    reportingDate: command.reportingDate,
    timezone: command.timezone,
    counts,
    checks,
    basis: "stored-excel-values-no-recalculation",
  };
}
