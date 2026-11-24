import { z } from "zod";
import type { QualityEvidence } from "./quality";
const uuid = z.string().uuid();
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((v) => {
    const d = new Date(v + "T00:00:00Z");
    return !v.startsWith("0000") && Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === v;
  }, "Invalid reporting date");
const timezone = z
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
export const generateReportSchema = z
  .object({
    templateId: uuid,
    versionId: uuid,
    reportingDate: date,
    timezone,
    mode: z.enum(["preview", "manual"]),
  })
  .strict();
export const reportRunReadSchema = z.object({ runId: uuid }).strict();
export const reportPreviewPageSchema = z
  .object({
    runId: uuid,
    sheetIndex: z.number().int().min(0).max(31),
    row: z.number().int().min(1).max(50000).default(1),
    column: z.number().int().min(1).max(512).default(1),
  })
  .strict();
export type GenerateReportCommand = z.output<typeof generateReportSchema>;
export type ReportPreviewPageCommand = z.output<typeof reportPreviewPageSchema>;
export const REPORT_OUTPUT_LIMITS = {
  bytes: 10 * 1024 * 1024,
  previewRows: 25,
  previewColumns: 12,
  previewTextChars: 500,
  previewHours: 24,
} as const;
export interface ReportGenerationIssue {
  code: string;
  severity: "warning" | "error";
  sheetKey?: string;
  sectionKey?: string;
  bindingKey?: string;
}
export interface ReportGenerationResult {
  runId: string;
  templateId: string;
  versionId: string;
  mode: "preview" | "manual";
  state: "blocked" | "validated" | "failed";
  previewReady: boolean;
  artifactSha256: string | null;
  reportingDate: string;
  timezone: string;
  issues: readonly ReportGenerationIssue[];
  quality?: QualityEvidence | null;
}
export interface ReportPreviewCell {
  row: number;
  column: number;
  value: string | number | boolean | null;
  styleId: number;
  truncated: boolean;
}
export interface ReportPreviewPage {
  runId: string;
  artifactSha256: string;
  sheetIndex: number;
  sheetNames: string[];
  row: number;
  column: number;
  lastRow: number;
  lastColumn: number;
  cells: ReportPreviewCell[];
  // Excel number formats and theme are preserved in the file, not interpreted here.
}
