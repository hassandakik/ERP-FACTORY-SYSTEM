/**
 * A small in-memory job API for heavy exports.
 *
 * A route that would hold the request open while it gathers data and renders a
 * workbook can instead start a job and answer 202 at once; the browser polls
 * GET /api/export-jobs/:id and fetches GET /api/export-jobs/:id/download when
 * the job is done (server/routes/stats/registerBackgroundExportJobRoutes.ts). The XLSX bytes
 * themselves are written on the workbook worker thread (./workbookWorker.ts).
 *
 * Jobs belong to the user who started them, finish or fail once, and are
 * forgotten EXPORT_JOB_TTL_MS (default 30 minutes) after they finish. At most
 * MAX_ACTIVE_JOBS_PER_USER run per user at a time.
 */
import { randomUUID } from "node:crypto";

import { logger } from "../logger";

export type ExportJobStatus = "running" | "done" | "failed";

export interface ExportJob {
  id: string;
  userId: string;
  label: string;
  fileName: string;
  contentType: string;
  status: ExportJobStatus;
  startedAt: number;
  finishedAt: number | null;
  error: string | null;
  bytes: Buffer | null;
}

export const MAX_ACTIVE_JOBS_PER_USER = 2;
const jobs = new Map<string, ExportJob>();

function ttlMs(): number {
  const parsed = Number.parseInt(process.env.EXPORT_JOB_TTL_MS ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 30 * 60 * 1000;
}

function sweep(now = Date.now()) {
  for (const [id, job] of jobs) {
    if (job.finishedAt !== null && now - job.finishedAt > ttlMs()) jobs.delete(id);
  }
}

export class ExportJobLimitError extends Error {
  constructor() {
    super(`At most ${MAX_ACTIVE_JOBS_PER_USER} exports can run at once; wait for one to finish.`);
    this.name = "ExportJobLimitError";
  }
}

/** Starts `produce` in the background and returns the job at once. */
export function startExportJob(options: {
  userId: string;
  label: string;
  fileName: string;
  contentType: string;
  produce: () => Promise<Buffer>;
}): ExportJob {
  sweep();
  const active = [...jobs.values()].filter((job) => job.userId === options.userId && job.status === "running");
  if (active.length >= MAX_ACTIVE_JOBS_PER_USER) throw new ExportJobLimitError();
  const job: ExportJob = {
    id: randomUUID(),
    userId: options.userId,
    label: options.label,
    fileName: options.fileName,
    contentType: options.contentType,
    status: "running",
    startedAt: Date.now(),
    finishedAt: null,
    error: null,
    bytes: null,
  };
  jobs.set(job.id, job);
  // setImmediate: the caller answers 202 before any export work starts.
  setImmediate(() => {
    options
      .produce()
      .then((bytes) => {
        job.bytes = bytes;
        job.status = "done";
      })
      .catch((error: unknown) => {
        logger.error("Export job failed", { module: "export-jobs", label: job.label, jobId: job.id, error });
        job.error = error instanceof Error ? error.message : String(error);
        job.status = "failed";
      })
      .finally(() => {
        job.finishedAt = Date.now();
      });
  });
  return job;
}

/** The job when it exists and belongs to `userId` (another user's job reads as missing). */
export function getExportJob(id: string, userId: string): ExportJob | null {
  sweep();
  const job = jobs.get(id);
  return job && job.userId === userId ? job : null;
}

/** What the status endpoint returns: no bytes, no owner. */
export function describeExportJob(job: ExportJob) {
  return {
    id: job.id,
    label: job.label,
    status: job.status,
    fileName: job.fileName,
    error: job.error,
    sizeBytes: job.bytes?.length ?? null,
    statusUrl: `/api/export-jobs/${job.id}`,
    downloadUrl: `/api/export-jobs/${job.id}/download`,
  };
}
