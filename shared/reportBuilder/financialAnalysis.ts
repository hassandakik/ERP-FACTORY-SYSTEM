import { z } from "zod";
import type { ReportAccountIdentity } from "./dataSources";
const key = z.string().regex(/^[A-Za-z][A-Za-z0-9_.-]{0,79}$/);
export const FINANCIAL_METRICS = [
  "opening",
  "debit",
  "credit",
  "movement",
  "closing",
  "debitBalance",
  "creditBalance",
] as const;
export type FinancialMetric = (typeof FINANCIAL_METRICS)[number];
export const FINANCIAL_LABELS: Record<FinancialMetric, string> = {
  opening: "Opening balance",
  debit: "Debit movement",
  credit: "Credit movement",
  movement: "Net movement",
  closing: "Closing balance",
  debitBalance: "Debit balance",
  creditBalance: "Credit balance",
};
export const FINANCIAL_FIELDS = [
  "label",
  "group",
  "companyId",
  "accountKind",
  "accountId",
  "currency",
  "sign",
  "rowType",
  ...FINANCIAL_METRICS,
] as const;
export type FinancialField = (typeof FINANCIAL_FIELDS)[number];
export const financialConfigSchema = z
  .object({
    groups: z
      .array(
        z
          .object({
            key,
            label: z.string().trim().min(1).max(200),
            bindingKey: key,
            sign: z.enum(["debit-positive", "credit-positive"]).default("debit-positive"),
          })
          .strict()
      )
      .min(1)
      .max(32),
    presentation: z.enum(["combined", "detailed", "both", "by-company"]).default("both"),
    columns: z
      .array(z.object({ field: z.enum(FINANCIAL_FIELDS), header: z.string().trim().min(1).max(200) }).strict())
      .min(2)
      .max(15),
    grandTotal: z.boolean().default(false),
    elimination: z
      .object({ mode: z.literal("matched-full-account-pairs"), bindingKey: key })
      .strict()
      .optional(),
    allowAssumedOpeningSide: z.boolean().default(false),
  })
  .strict()
  .superRefine((v, ctx) => {
    const issue = (message: string) => ctx.addIssue({ code: "custom", message });
    validateFinancialLayout(v, issue);
    validateFinancialTotals(v, issue);
  });
export type FinancialConfig = z.output<typeof financialConfigSchema>;
type FinancialIssue = (message: string) => void;
const uniqueValues = (a: readonly string[]) => new Set(a).size === a.length;
const hasFinancialColumn = (v: FinancialConfig, field: string) => v.columns.some((c) => c.field === field);

function invalidFinancialColumns(v: FinancialConfig): boolean {
  return (
    !uniqueValues(v.groups.map((g) => g.key)) ||
    !uniqueValues(v.columns.map((c) => c.field)) ||
    v.columns[0].field !== "label" ||
    !v.columns.some((c) => FINANCIAL_METRICS.some((m) => m === c.field))
  );
}

function validateFinancialLayout(v: FinancialConfig, issue: FinancialIssue): void {
  if (invalidFinancialColumns(v))
    issue(
      "Financial columns require unique fields, a leading label and at least one metric; group keys must be unique"
    );
  if (
    (v.presentation === "detailed" || v.presentation === "both" || v.presentation === "by-company") &&
    !hasFinancialColumn(v, "companyId")
  )
    issue("Detailed/company breakdown requires a company ID column");
  if (v.presentation === "both" && !hasFinancialColumn(v, "rowType"))
    issue("Combined and detailed presentation requires a row type column");
}

function validateFinancialTotals(v: FinancialConfig, issue: FinancialIssue): void {
  if (v.elimination && !v.grandTotal) issue("Elimination requires a consolidated grand total");
  if (v.grandTotal && new Set(v.groups.map((g) => g.sign)).size !== 1)
    issue("Grand total requires a common balance sign convention");
  if (new Set(v.groups.map((g) => g.sign)).size > 1 && !hasFinancialColumn(v, "sign"))
    issue("Mixed sign conventions require a visible sign column");
}

export type FinancialValues = Readonly<Record<FinancialMetric, string>>;
export interface FinancialGroupResult {
  readonly key: string;
  readonly label: string;
  readonly sign: "debit-positive" | "credit-positive";
  readonly members: readonly ReportAccountIdentity[];
  readonly values: FinancialValues;
}
export interface FinancialSectionResult {
  readonly sheetKey: string;
  readonly sectionKey: string;
  readonly basis: "posted-ledger-usd";
  readonly currency: "USD";
  readonly from: string | null;
  readonly asOf: string;
  readonly groups: readonly FinancialGroupResult[];
  readonly grandTotal: FinancialGroupResult | null;
  readonly assumedOpeningSideCount: number;
  readonly elimination?: {
    readonly mode: "matched-full-account-pairs";
    readonly linkIds: readonly number[];
    readonly eliminatedMembers: readonly ReportAccountIdentity[];
    readonly before: FinancialValues;
    readonly adjustment: FinancialValues;
    readonly after: FinancialValues;
  };
}
