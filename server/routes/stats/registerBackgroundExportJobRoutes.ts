/**
 * Status and download for background workbook exports (server/services/exportJobs.ts).
 * A job is visible only to the user who started it.
 */
import type { Express, Request, Response } from "express";

import { requireAuth } from "../../auth";
import { sendHttpError } from "../../lib/httpHandlers";
import { describeWorkbookJob, getExportJob, sendExportJobFile } from "../../services/exportJobs";

async function ownJob(req: Request, res: Response) {
  const job = await getExportJob(String(req.params.id), "workbook");
  if (job && job.startedBy === req.session.userId) return job;
  res.status(404).json({ message: "Export job not found" });
  return null;
}

export function registerBackgroundExportJobRoutes(app: Express) {
  app.get("/api/export-jobs/:id", requireAuth, async (req: Request, res: Response) => {
    try {
      const job = await ownJob(req, res);
      if (!job) return;
      res.setHeader("Cache-Control", "no-store");
      res.json(describeWorkbookJob(job));
    } catch (error: unknown) {
      sendHttpError(res, error);
    }
  });

  app.get("/api/export-jobs/:id/download", requireAuth, async (req: Request, res: Response) => {
    try {
      const job = await ownJob(req, res);
      if (!job || (await sendExportJobFile(res, job.id, job.fileName))) return;
      res.status(409).json({ message: "Export is not ready", ...describeWorkbookJob(job) });
    } catch (error: unknown) {
      sendHttpError(res, error);
    }
  });
}
