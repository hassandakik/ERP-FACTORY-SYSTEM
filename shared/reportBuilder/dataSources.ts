import { z } from "zod";
import { manualInputSelectionSchema } from "./manualInputs";
import { fxClosingConfigSchema } from "./fxConfig";
import {
  validateAccountScope,
  validateFxClosingScope,
  validateIntercompanyScope,
  validateManualInputScope,
  validateRecordSelection,
  validateSourcePeriod,
  type SourceRequestIssue,
} from "./sourceRequestChecks";

export const REPORT_SOURCE_LIMITS = { companies: 20, ids: 200, rows: 5000 } as const;

export const REPORT_SOURCE_IDS = [
  "account-balances",
  "account-statement",
  "manual-inputs",
  "account-fx-closing",
  "intercompany-links",
  "posted-voucher-lines",
  "erp-logistics",
  "sp-logistics",
  "factory-tracker",
  "git-agent-adjustments",
  "erp-containers",
  "factory-containers",
  "supplier-partner-containers",
  "supplier-partner-prepayments",
  "supplier-partner-offloads",
  "transporter-due-dates",
  "transporter-allocations",
  "retail-completed-sales",
  "property-contracts",
  "property-posted-payments",
  "stock-item-master",
  "factory-bale-records",
] as const;
export type ReportSourceId = (typeof REPORT_SOURCE_IDS)[number];

export const REPORT_ACCOUNT_KINDS = [
  "ledger",
  "bank",
  "fixedAsset",
  "supplier",
  "employee",
  "factorySupplier",
  "customer",
] as const;
export type ReportAccountKind = (typeof REPORT_ACCOUNT_KINDS)[number];

const positiveId = z.number().int().min(1).max(2147483647);
export const REPORT_ACCOUNT_SELECTION_LIMIT = 500;
export const accountIdentitySchema = z
  .object({
    companyId: positiveId,
    accountKind: z.enum(REPORT_ACCOUNT_KINDS),
    accountId: positiveId,
  })
  .strict();
export type ReportAccountIdentity = z.output<typeof accountIdentitySchema>;
export const accountIdentityKey = (a: ReportAccountIdentity): string =>
  a.companyId + ":" + a.accountKind + ":" + a.accountId;
export function sortAccountIdentities(items: readonly ReportAccountIdentity[]): ReportAccountIdentity[] {
  return [...items]
    .sort(
      (a, b) => a.companyId - b.companyId || a.accountKind.localeCompare(b.accountKind) || a.accountId - b.accountId
    )
    .map(({ companyId, accountKind, accountId }) => ({ companyId, accountKind, accountId }));
}
export const accountSelectionSchema = z
  .array(accountIdentitySchema)
  .min(1)
  .max(REPORT_ACCOUNT_SELECTION_LIMIT)
  .refine((items) => new Set(items.map(accountIdentityKey)).size === items.length, "Duplicate account selection")
  .refine(
    (items) => new Set(items.map((a) => a.companyId)).size <= REPORT_SOURCE_LIMITS.companies,
    "Too many companies"
  );

const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const parsed = new Date(value + "T00:00:00.000Z");
    return (
      Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value && !value.startsWith("0000")
    );
  }, "Invalid calendar date");
const ids = z
  .array(positiveId)
  .min(1)
  .max(REPORT_SOURCE_LIMITS.ids)
  .refine((values) => new Set(values).size === values.length, "Duplicate IDs");

export const reportSourceRequestSchema = z
  .object({
    source: z.enum(REPORT_SOURCE_IDS),
    companyIds: z
      .array(positiveId)
      .min(1)
      .max(REPORT_SOURCE_LIMITS.companies)
      .refine((values) => new Set(values).size === values.length, "Duplicate companies"),
    recordIds: ids.optional(),
    companyRecords: z
      .array(z.object({ companyId: positiveId, recordIds: ids }).strict())
      .min(1)
      .max(REPORT_SOURCE_LIMITS.companies)
      .optional(),
    accountKind: z.enum(REPORT_ACCOUNT_KINDS).optional(),
    accountSelections: accountSelectionSchema.optional(),
    fxClosing: fxClosingConfigSchema.optional(),
    manualInputs: manualInputSelectionSchema.optional(),
    from: date.optional(),
    asOf: date.optional(),
    maxRows: z.number().int().min(1).max(REPORT_SOURCE_LIMITS.rows).default(REPORT_SOURCE_LIMITS.rows),
  })
  .strict()
  .superRefine((request, context) => {
    if (request.from && (!request.asOf || request.from > request.asOf)) {
      context.addIssue({ code: z.ZodIssueCode.custom, message: "Invalid date range", path: ["from"] });
    }
    const issue: SourceRequestIssue = (message) => context.addIssue({ code: z.ZodIssueCode.custom, message });
    validateRecordSelection(request, issue);
    validateAccountScope(request, issue);
    validateManualInputScope(request, issue);
    validateFxClosingScope(request, issue);
    validateIntercompanyScope(request, issue);
    validateSourcePeriod(request, issue);
  });
export type ReportSourceRequest = z.output<typeof reportSourceRequestSchema>;

export function reportRecordIdsForCompany(request: ReportSourceRequest, companyId: number): number[] | undefined {
  return request.companyRecords?.find((selection) => selection.companyId === companyId)?.recordIds ?? request.recordIds;
}

export type ReportCellValue = string | number | boolean | null;
export type ReportSourceRow = Readonly<Record<string, ReportCellValue>> & {
  readonly companyId: number;
  readonly recordId: number;
};
export type ReportColumnType = "text" | "integer" | "decimal" | "date" | "timestamp" | "boolean";
export interface ReportSourceColumn {
  key: string;
  type: ReportColumnType;
  nullable: boolean;
}
export interface ReportSourceDescriptor {
  id: ReportSourceId;
  label: string;
  basis: "posted-ledger-usd" | "recorded-transaction" | "current-state" | "monetary-closing" | "report-manual-input";
  columns: readonly ReportSourceColumn[];
  notes: string;
}
export interface ReportSourceResult {
  source: ReportSourceId;
  companyIds: readonly number[];
  columns: readonly ReportSourceColumn[];
  rows: readonly ReportSourceRow[];
  emptyCompanyIds: readonly number[];
  basis: ReportSourceDescriptor["basis"];
  from: string | null;
  asOf: string | null;
  consistency: "single-read-transaction";
}

export class ReportSourceError extends Error {
  constructor(
    readonly code:
      | "FORBIDDEN"
      | "INVALID_REQUEST"
      | "SOURCE_LIMIT"
      | "MISSING_RECORD"
      | "SOURCE_CONTRACT"
      | "SOURCE_UNAVAILABLE"
      | "SNAPSHOT_TIMEOUT"
      | "CANCELLED",
    message: string
  ) {
    super(message);
    this.name = "ReportSourceError";
  }
}
