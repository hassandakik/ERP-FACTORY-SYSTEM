import { z } from "zod";
import { manualInputSelectionSchema } from "./manualInputs";
import { fxClosingConfigSchema, isFxAccountKind } from "./fxConfig";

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
    if (request.recordIds && request.companyRecords) {
      context.addIssue({ code: z.ZodIssueCode.custom, message: "Select either common IDs or company-qualified IDs" });
    }
    if (request.companyRecords) {
      const companyIds = request.companyRecords.map((selection) => selection.companyId);
      if (
        new Set(companyIds).size !== companyIds.length ||
        companyIds.length !== request.companyIds.length ||
        companyIds.some((id) => !request.companyIds.includes(id))
      ) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Company-qualified selections must match the requested scope",
        });
      }
    }
    if (request.source === "account-balances" || request.source === "account-fx-closing") {
      if (request.accountSelections) {
        const selectedCompanies = new Set(request.accountSelections.map((a) => a.companyId));
        if (
          request.accountKind ||
          request.recordIds ||
          request.companyRecords ||
          selectedCompanies.size !== request.companyIds.length ||
          request.companyIds.some((companyId) => !selectedCompanies.has(companyId)) ||
          request.accountSelections.length > request.maxRows
        ) {
          context.addIssue({ code: z.ZodIssueCode.custom, message: "Invalid mixed account selection or scope" });
        }
      }
      if (
        (!request.accountSelections && (!request.accountKind || (!request.recordIds && !request.companyRecords))) ||
        !request.asOf
      ) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Balances require account kind, explicit IDs and as-of date",
        });
      }
    } else if (request.source === "account-statement") {
      if (
        request.companyIds.length !== 1 ||
        !request.accountKind ||
        request.recordIds?.length !== 1 ||
        request.companyRecords ||
        request.accountSelections ||
        !request.asOf ||
        request.maxRows < 2
      )
        context.addIssue({
          code: "custom",
          message: "Statement requires one explicit canonical account, as-of date and at least two rows",
        });
    } else if (request.accountKind || request.accountSelections) {
      context.addIssue({ code: z.ZodIssueCode.custom, message: "Account kind is only supported for balances" });
    }
    if (request.source === "manual-inputs") {
      if (
        !request.manualInputs ||
        request.companyIds.length !== 1 ||
        !request.asOf ||
        request.from ||
        request.recordIds ||
        request.companyRecords ||
        request.manualInputs.entries.length > request.maxRows
      )
        context.addIssue({
          code: "custom",
          message: "Manual inputs require one owning company, explicit typed keys and date",
        });
    } else if (request.manualInputs)
      context.addIssue({ code: "custom", message: "Manual selection requires manual-inputs source" });
    if (request.source === "account-fx-closing") {
      if (
        !request.fxClosing ||
        !request.accountSelections ||
        request.from ||
        request.accountSelections.some((a) => !isFxAccountKind(a.accountKind))
      ) {
        context.addIssue({
          code: "custom",
          message:
            "FX closing requires explicit eligible monetary accounts and an as-of date, without a movement period",
        });
      }
    } else if (request.fxClosing)
      context.addIssue({ code: "custom", message: "FX closing configuration requires FX source" });
    if (
      request.source === "intercompany-links" &&
      (!request.recordIds ||
        request.companyRecords ||
        request.companyIds.length < 2 ||
        request.recordIds.length > request.maxRows)
    ) {
      context.addIssue({
        code: "custom",
        message: "Intercompany links require explicit link IDs and both company scopes",
      });
    }
    if (
      [
        "posted-voucher-lines",
        "property-posted-payments",
        "supplier-partner-offloads",
        "account-statement",
        "manual-inputs",
      ].includes(request.source)
    ) {
      if (!request.asOf) context.addIssue({ code: z.ZodIssueCode.custom, message: "As-of date required" });
    } else if (
      request.source !== "account-balances" &&
      request.source !== "account-fx-closing" &&
      (request.from || request.asOf)
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Current-state source does not support historical periods",
      });
    }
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
