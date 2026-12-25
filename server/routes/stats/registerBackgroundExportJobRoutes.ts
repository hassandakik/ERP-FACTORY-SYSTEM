/**
 * Status and download for background export jobs (server/lib/exportWorker/exportJobs.ts).
 * A job is visible only to the user who started it.
 */
import { contentDisposition } from "../../lib/contentDisposition";
import type { Express, Request, Response } from "express";

import { requireAuth } from "../../auth";
import { describeExportJob, getExportJob } from "../../lib/exportWorker/exportJobs";

function ownJob(req: Request, res: Response) {
  const job = req.session.userId ? getExportJob(String(req.params.id), req.session.userId) : null;
  if (!job) res.status(404).json({ message: "Export job not found" });
  return job;
}

export function registerBackgroundExportJobRoutes(app: Express) {
  app.get("/api/export-jobs/:id", requireAuth, (req: Request, res: Response) => {
    const job = ownJob(req, res);
    if (!job) return;
    res.setHeader("Cache-Control", "no-store");
    res.json(describeExportJob(job));
  });

  app.get("/api/export-jobs/:id/download", requireAuth, (req: Request, res: Response) => {
    const job = ownJob(req, res);
    if (!job) return;
    if (job.status !== "done" || !job.bytes) {
      return res.status(409).json({ message: "Export is not ready", ...describeExportJob(job) });
    }
    res.setHeader("Content-Type", job.contentType);
    res.setHeader("Content-Disposition", contentDisposition(job.fileName));
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Length", String(job.bytes.length));
    res.end(job.bytes);
  });
}
