import { z } from "zod";
const uuid = z.string().uuid();
export const listReportHistorySchema = z
  .object({
    templateId: uuid.optional(),
    mode: z.enum(["preview", "manual", "scheduled"]).optional(),
    state: z.enum(["queued", "running", "validated", "blocked", "failed"]).optional(),
    after: z
      .object({ createdAt: z.string().datetime({ offset: true }), id: uuid })
      .strict()
      .optional(),
    limit: z.number().int().min(1).max(100).default(50),
  })
  .strict();
export const reportHistoryDetailSchema = z.object({ runId: uuid }).strict();
export interface ReportHistoryItem {
  id: string;
  templateId: string;
  versionId: string;
  mode: string;
  state: string;
  reportingDate: string | null;
  timezone: string;
  scheduledFor: string | null;
  createdAt: string;
  finishedAt: string | null;
  artifact: {
    state: "available" | "expired" | "removed" | "unavailable";
    sizeBytes: number;
    sha256: string;
    expiresAt: string | null;
  } | null;
}
export interface ReportHistoryDetail extends ReportHistoryItem {
  issues: { code: string; severity: string; worksheetKey: string | null }[];
  deliveryCounts: Record<string, number>;
}
export const ARCHIVE_LIMITS = { batch: 50, orphanAgeHours: 48 } as const;
