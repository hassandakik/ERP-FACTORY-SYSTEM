// Extracted from ./spGoldenCoastCutoverFifoRoutes.ts
import type { NextFunction, Request, Response } from "express";
import { db } from "../../../db";
import { releaseDebtEnglish } from "../../../i18n/finalCloseoutEnglish";
import { sendHttpError } from "../../../lib/httpHandlers";
import { requireSpCompany } from "../spHelpers";
import {
  RETIRED_GOLDEN_COAST_MUTATIONS,
  isGoldenCoastCompany,
} from "../../../services/sp/golden-coast-cutover-fifo/spGoldenCoastCutoverFifoHelpers";

function isRetiredGoldenCoastMutation(req: Request): boolean {
  if (req.baseUrl !== "/api/sp") return false;
  return RETIRED_GOLDEN_COAST_MUTATIONS.some(({ method, pattern }) => req.method === method && pattern.test(req.path));
}

export async function guardLegacyGoldenCoastMutation(req: Request, res: Response, next: NextFunction): Promise<void> {
  if (!isRetiredGoldenCoastMutation(req)) {
    next();
    return;
  }

  try {
    const companyId = await requireSpCompany(req, res);
    if (!companyId) return;
    if (!(await isGoldenCoastCompany(db, companyId))) {
      next();
      return;
    }
    res.status(410).json({
      code: "GC_LEGACY_POSTING_RETIRED",
      message: releaseDebtEnglish(
        "This Golden Coast legacy mutation is retired by the September 1 redesign. Legacy records remain readable, but production changes must use the replacement Golden Coast workflow."
      ),
    });
  } catch (error) {
    sendHttpError(res, error);
  }
}
