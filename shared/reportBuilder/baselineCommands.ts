import { z } from "zod";
const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((v) => {
    const d = new Date(v + "T00:00:00Z");
    return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === v && !v.startsWith("0000");
  });
const zone = z
  .string()
  .min(1)
  .max(100)
  .refine((v) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: v });
      return true;
    } catch {
      return false;
    }
  });
const cell = z.strictObject({
  sheet: z.string().min(1).max(31),
  address: z.string().regex(/^[A-Z]{1,3}[1-9]\d{0,5}$/),
});
const decimal = z
  .string()
  .regex(/^\d+(?:\.\d{1,6})?$/)
  .max(12);
const unit = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("currency"), code: z.string().regex(/^[A-Z]{3}$/) }),
  z.strictObject({ kind: z.literal("quantity"), label: z.string().trim().min(1).max(50) }),
  z.strictObject({ kind: z.literal("scalar") }),
]);
export const baselineCheckSchema = z
  .strictObject({
    key: z.string().regex(/^[A-Za-z][A-Za-z0-9_.-]{0,79}$/),
    original: cell,
    generated: cell,
    unit,
    tolerance: decimal.default("0"),
  })
  .refine(
    (v) => Number(v.tolerance) <= (v.unit.kind === "currency" ? 0.01 : 0.000001),
    "Tolerance exceeds supported bound"
  );
export const baselineComparisonSchema = z
  .strictObject({
    runId: z.string().uuid(),
    reportingDate: day,
    timezone: zone,
    confirmSameScopeAndBasis: z.literal(true),
    checks: z.array(baselineCheckSchema).min(1).max(100),
  })
  .superRefine((v, ctx) => {
    const unique = (a: string[]) => new Set(a).size === a.length;
    if (
      !unique(v.checks.map((c) => c.key)) ||
      !unique(v.checks.map((c) => JSON.stringify(c.original))) ||
      !unique(v.checks.map((c) => JSON.stringify(c.generated)))
    )
      ctx.addIssue({ code: "custom", message: "Duplicate comparison target" });
  });
export type BaselineComparisonCommand = z.output<typeof baselineComparisonSchema>;
export type BaselineCheck = z.output<typeof baselineCheckSchema>;
export const BASELINE_METADATA_BYTES = 64 * 1024;
export type BaselineCellState = "numeric" | "missing" | "hidden" | "error" | "non-numeric" | "missing-formula-cache";
export interface BaselineCheckResult {
  key: string;
  state: "match" | "difference" | "unavailable";
  unit: BaselineCheck["unit"];
  tolerance: string;
  originalState: BaselineCellState;
  generatedState: BaselineCellState;
  originalWasFormula: boolean;
  originalValue: string | null;
  generatedValue: string | null;
  difference: string | null;
}
export interface BaselineComparisonResult {
  runId: string;
  originalSha256: string;
  artifactSha256: string;
  reportingDate: string;
  timezone: string;
  counts: { match: number; difference: number; unavailable: number };
  checks: BaselineCheckResult[];
  // Not an independent ledger audit: original values are stored/cached Excel values.
  basis: "stored-excel-values-no-recalculation";
}
