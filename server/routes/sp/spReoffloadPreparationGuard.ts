import type { Express, NextFunction, Request, Response } from "express";

import { requireAuth } from "../../auth";

import { sendHttpError } from "../../lib/httpHandlers";
import { requireSpCompany } from "./spHelpers";

import { prepareReoffload } from "../../services/sp/prepareReoffload";

/**
 * The legacy offload concurrency guard treats every historical sp_offloads row
 * as active. After a fully audited reversal, archive the old operational rows
 * immediately before corrected re-offload. The immutable reversal row retains
 * the complete offload, charge, movement and voucher snapshot.
 */
async function prepareCorrectedReoffload(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const companyId = await requireSpCompany(req, res);
    if (!companyId) return;

    const containerId = Number(req.body?.containerId);
    if (!Number.isInteger(containerId) || containerId <= 0) {
      next();
      return;
    }

    await prepareReoffload({ containerId, companyId });

    next();
  } catch (error: unknown) {
    sendHttpError(res, error);
  }
}

export function registerSpReoffloadPreparationGuard(app: Express): void {
  app.post("/api/sp/offload", requireAuth, (req, res, next) => {
    void prepareCorrectedReoffload(req, res, next);
  });
}
