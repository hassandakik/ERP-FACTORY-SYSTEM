import { z } from "zod";
import { reportSourceRequestSchema, type ReportSourceResult } from "./dataSources";

export const REPORT_SNAPSHOT_LIMITS = {
  datasets: 64,
  companies: 20,
  companyReads: 256,
  rows: 50000,
  bytes: 32 * 1024 * 1024,
  pageRows: 250,
  timeoutMs: 60000,
  statementTimeoutMs: 15000,
} as const;

const calendarDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const parsed = new Date(value + "T00:00:00.000Z");
    return (
      !value.startsWith("0000") && Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
    );
  }, "Invalid reporting date");

const timezone = z
  .string()
  .min(1)
  .max(100)
  .refine((value) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: value });
      return true;
    } catch {
      return false;
    }
  }, "Invalid timezone");

export const reportSnapshotRequestSchema = z
  .object({
    reportingDate: calendarDate,
    timezone,
    datasets: z
      .array(
        z
          .object({
            key: z.string().regex(/^[A-Za-z][A-Za-z0-9_.-]{0,79}$/),
            request: reportSourceRequestSchema,
          })
          .strict()
      )
      .min(1)
      .max(REPORT_SNAPSHOT_LIMITS.datasets),
    maxRows: z.number().int().min(1).max(REPORT_SNAPSHOT_LIMITS.rows).default(REPORT_SNAPSHOT_LIMITS.rows),
    maxBytes: z.number().int().min(1024).max(REPORT_SNAPSHOT_LIMITS.bytes).default(REPORT_SNAPSHOT_LIMITS.bytes),
  })
  .strict()
  .superRefine((input, context) => {
    if (new Set(input.datasets.map((dataset) => dataset.key)).size !== input.datasets.length) {
      context.addIssue({ code: z.ZodIssueCode.custom, message: "Duplicate dataset keys" });
    }
    const companies = new Set(input.datasets.flatMap((dataset) => dataset.request.companyIds));
    const companyReads = input.datasets.reduce((sum, dataset) => sum + dataset.request.companyIds.length, 0);
    if (companies.size > REPORT_SNAPSHOT_LIMITS.companies || companyReads > REPORT_SNAPSHOT_LIMITS.companyReads) {
      context.addIssue({ code: z.ZodIssueCode.custom, message: "Report company-read budget exceeded" });
    }
    if (input.datasets.some(({ request }) => request.asOf && request.asOf > input.reportingDate)) {
      context.addIssue({ code: z.ZodIssueCode.custom, message: "Dataset period ends after reporting date" });
    }
  });

export type ReportSnapshotRequest = z.output<typeof reportSnapshotRequestSchema>;

export interface ReportDatasetProvenance {
  readonly key: string;
  readonly source: ReportSourceResult["source"];
  readonly companyIds: readonly number[];
  readonly basis: ReportSourceResult["basis"];
  readonly from: string | null;
  readonly asOf: string | null;
  readonly rowCount: number;
  readonly bytes: number;
  readonly emptyCompanyIds: readonly number[];
  readonly requestSha256: string;
  readonly dataSha256: string;
}

export interface ReportSnapshotMetadata {
  readonly version: 1;
  readonly capturedAt: string;
  readonly reportingDate: string;
  readonly timezone: string;
  readonly companyIds: readonly number[];
  readonly consistency: "single-postgresql-repeatable-read";
  readonly historicalKnowledgeReconstructed: false;
  readonly rowCount: number;
  readonly bytes: number;
  readonly uniqueReads: number;
  readonly datasets: readonly ReportDatasetProvenance[];
  readonly sha256: string;
}

export interface ReportSnapshot {
  readonly metadata: ReportSnapshotMetadata;
  readonly datasets: readonly { readonly key: string; readonly data: ReportSourceResult }[];
}
