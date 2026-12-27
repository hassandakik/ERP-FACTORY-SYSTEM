/**
 * Background exports someone waits for: the all-company ZIP and workbooks that
 * take too long for one request. The route starts a job and answers at once;
 * the browser polls the job and downloads its file when it is done.
 *
 * Progress and the finished file are in export_jobs (migration 0122), so any
 * running server can answer the poll and the download. A job whose server
 * stopped (a deploy, a crash) reads as failed once its heartbeat is stale.
 */
import { and, eq, getTableColumns, lt, sql } from "drizzle-orm";
import type { PgUpdateSetSource } from "drizzle-orm/pg-core";
import type { Response } from "express";
import { z } from "zod";
import { exportJobs, type ExportJobStep } from "@shared/schema";
import { db } from "../db";
import { contentDisposition } from "../lib/contentDisposition";
import { logger } from "../lib/logger";

export const MAX_ACTIVE_WORKBOOKS_PER_USER = 2;
const MAX_STEPS = 200;
const HEARTBEAT_MS = 30 * 1000;
const STOPPED_MESSAGE = "The server restarted before the export finished. Start the export again.";
/** The server that ran the job has not reported for four heartbeats. */
const serverStopped = sql<boolean>`(${exportJobs.status} = 'running' AND ${exportJobs.heartbeatAt} < now() - interval '2 minutes')`;

type NewExportJob = Pick<typeof exportJobs.$inferInsert, "startedBy" | "kind" | "mode" | "fileName" | "contentType">;

export class ExportJobLimitError extends Error {
  constructor() {
    super(`At most ${MAX_ACTIVE_WORKBOOKS_PER_USER} exports can run at once; wait for one to finish.`);
    this.name = "ExportJobLimitError";
  }
}

/** A job this server is running. Steps are saved in the order they are added; a failed save never stops the export. */
export class RunningExportJob {
  private readonly steps: ExportJobStep[] = [];
  private saving: Promise<void> = Promise.resolve();
  private readonly heartbeat: ReturnType<typeof setInterval>;

  constructor(readonly id: string) {
    this.heartbeat = setInterval(() => this.save(), HEARTBEAT_MS);
    this.heartbeat.unref();
  }

  addStep(message: string, type: ExportJobStep["type"] = "info"): void {
    const time = new Date().toLocaleTimeString("en-US", {
      hour12: false,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    this.steps.push({ time, message, type });
    if (this.steps.length > MAX_STEPS) this.steps.shift();
    this.save();
  }

  private save(): void {
    this.saving = this.saving
      .then(async () => {
        await this.update({});
      })
      .catch((error: unknown) => {
        logger.warn("Export progress was not saved", { module: "export-jobs", jobId: this.id, error });
      });
  }

  private async update(changes: PgUpdateSetSource<typeof exportJobs>): Promise<void> {
    await db
      .update(exportJobs)
      .set({ ...changes, steps: [...this.steps], heartbeatAt: sql`now()` })
      .where(and(eq(exportJobs.id, this.id), eq(exportJobs.status, "running")));
  }

  private async end(changes: PgUpdateSetSource<typeof exportJobs>): Promise<void> {
    clearInterval(this.heartbeat);
    await this.saving;
    await this.update({ ...changes, finishedAt: sql`now()` });
  }

  async finish(content?: Buffer): Promise<void> {
    await this.end({ status: "done", content, sizeBytes: content?.length });
  }

  /** Never throws: when even this cannot be saved, the stale heartbeat reports the job as failed. */
  async fail(error: string): Promise<void> {
    this.addStep(`Failed: ${error}`, "error");
    try {
      await this.end({ status: "failed", error });
    } catch (saveError) {
      logger.error("Export job result was not saved", { module: "export-jobs", jobId: this.id, error: saveError });
    }
  }
}

/** Records a new job and drops the ones that ended more than 30 minutes ago. */
export async function createExportJob(job: NewExportJob): Promise<RunningExportJob> {
  const id = await db.transaction(async (tx) => {
    await tx
      .delete(exportJobs)
      .where(
        lt(sql`COALESCE(${exportJobs.finishedAt}, ${exportJobs.heartbeatAt})`, sql`now() - interval '30 minutes'`)
      );
    if (job.kind === "workbook") {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('export-jobs'), hashtext(${job.startedBy}))`);
      const active = await tx.$count(
        exportJobs,
        and(
          eq(exportJobs.startedBy, job.startedBy),
          eq(exportJobs.kind, "workbook"),
          eq(exportJobs.status, "running"),
          sql`NOT ${serverStopped}`
        )
      );
      if (active >= MAX_ACTIVE_WORKBOOKS_PER_USER) throw new ExportJobLimitError();
    }
    const [created] = await tx.insert(exportJobs).values(job).returning({ id: exportJobs.id });
    return created.id;
  });
  return new RunningExportJob(id);
}

const { content: _content, ...withoutContent } = getTableColumns(exportJobs);

/** The job without its file, or null. A job whose server stopped is reported as failed. */
export async function getExportJob(id: string, kind: "all-companies" | "workbook") {
  if (!z.uuid().safeParse(id).success) return null;
  const [job] = await db
    .select({ ...withoutContent, hasFile: sql<boolean>`${exportJobs.content} IS NOT NULL`, serverStopped })
    .from(exportJobs)
    .where(and(eq(exportJobs.id, id), eq(exportJobs.kind, kind)));
  if (!job) return null;
  return job.serverStopped ? { ...job, status: "failed" as const, error: STOPPED_MESSAGE } : job;
}

/** Starts `produce` in the background and returns the job at once. */
export async function startWorkbookJob(
  options: Pick<NewExportJob, "startedBy" | "fileName" | "contentType"> & { produce: () => Promise<Buffer> }
) {
  const { produce, ...file } = options;
  const running = await createExportJob({ ...file, kind: "workbook", mode: "download" });
  // setImmediate: the caller answers 202 before any export work starts.
  setImmediate(() => {
    produce()
      .then((content) => running.finish(content))
      .catch(async (error: unknown) => {
        logger.error("Export job failed", { module: "export-jobs", jobId: running.id, error });
        await running.fail(error instanceof Error ? error.message : String(error));
      });
  });
  return describeWorkbookJob({
    id: running.id,
    status: "running",
    fileName: file.fileName,
    error: null,
    sizeBytes: null,
  });
}

/** What the workbook status endpoint returns: no file, no owner. */
export function describeWorkbookJob(
  job: Pick<typeof exportJobs.$inferSelect, "id" | "status" | "fileName" | "error" | "sizeBytes">
) {
  return {
    id: job.id,
    status: job.status,
    fileName: job.fileName,
    error: job.error,
    sizeBytes: job.sizeBytes,
    statusUrl: `/api/export-jobs/${job.id}`,
    downloadUrl: `/api/export-jobs/${job.id}/download`,
  };
}

/** Sends a finished job's file; false when it has none (any more). */
export async function sendExportJobFile(res: Response, id: string, fileName: string): Promise<boolean> {
  const [file] = await db
    .select({ content: exportJobs.content, contentType: exportJobs.contentType })
    .from(exportJobs)
    .where(and(eq(exportJobs.id, id), eq(exportJobs.status, "done")));
  if (!file?.content) return false;
  res.setHeader("Content-Type", file.contentType);
  res.setHeader("Content-Disposition", contentDisposition(fileName));
  res.setHeader("Content-Length", String(file.content.length));
  res.setHeader("Cache-Control", "no-store");
  res.end(file.content);
  return true;
}
