// Extracted from ./spGoldenCoastHadiTransferRoutes.ts
import type { Request, Response } from "express";
import { db } from "../../../db";
import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";

import { requireGoldenCoastCompany } from "../requireGoldenCoastCompany";

import { loadHadiTransferReadiness } from "../../../services/sp/golden-coast-hadi-transfer/loadHadiTransferReadiness";

export async function handleReadiness(req: Request, res: Response): Promise<void> {
  try {
    const companyId = await requireGoldenCoastCompany(db, req, res, "GC_PHASE7_NOT_CONFIGURED");
    if (!companyId) return;

    const result = await loadHadiTransferReadiness(companyId);

    res.json(result);
  } catch (error) {
    logger.error("Golden Coast Phase 7 readiness failed", { error });
    sendHttpError(res, error);
  }
}
