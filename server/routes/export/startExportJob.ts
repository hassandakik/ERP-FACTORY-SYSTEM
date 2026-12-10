// Extracted from ./registerExportRecipientAndJobRoutes.ts
import type { Request, Response } from "express";
import { logger } from "../../lib/logger";
import { createJob } from "../../services/exportJobManager";
import { invalidExportDateRange } from "../../services/export-excel/workbook";

export function startExportJob(req: Request, res: Response) {
  const { mode, fromDate, toDate } = req.body;
  if (mode !== "download" && mode !== "email") {
    return { done: true as const, value: res.status(400).json({ message: "mode must be 'download' or 'email'" }) };
  }
  const invalidDate = invalidExportDateRange(fromDate, toDate);
  if (invalidDate) return { done: true as const, value: res.status(400).json({ message: invalidDate }) };
  const _t = Date.now();
  logger.info("Export start requested", { module: "export", action: "start", status: mode });

  const job = createJob(mode);
  res.json({ jobId: job.id });
  return { done: false as const, mode, fromDate, toDate, _t, job };
}
