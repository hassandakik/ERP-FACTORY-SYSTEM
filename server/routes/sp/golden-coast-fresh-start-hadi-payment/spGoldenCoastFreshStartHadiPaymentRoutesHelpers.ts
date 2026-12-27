// Extracted from ./spGoldenCoastFreshStartHadiPaymentRoutes.ts
import type { Request, Response } from "express";
import { db } from "../../../db";
import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";

import { requireGoldenCoastCompany } from "../requireGoldenCoastCompany";
import { FreshStartHadiRouteError } from "../../../services/sp/golden-coast-fresh-start-hadi-payment/spGoldenCoastFreshStartHadiPaymentResolvePair";

import { loadHadiPaymentReadiness } from "../../../services/sp/golden-coast-fresh-start-hadi-payment/loadHadiPaymentReadiness";

export async function handleReadiness(req: Request, res: Response): Promise<void> {
  try {
    const companyId = await requireGoldenCoastCompany(db, req, res, "GC_FS_HADI_NOT_CONFIGURED");
    if (!companyId) return;
    const result = await loadHadiPaymentReadiness(companyId);
    res.json(result);
  } catch (error) {
    logger.error("Golden Coast Fresh Start HADI payment readiness failed", {
      error,
    });
    if (error instanceof FreshStartHadiRouteError) {
      res.status(error.status).json({ code: error.code, message: error.message });
      return;
    }
    sendHttpError(res, error);
  }
}
