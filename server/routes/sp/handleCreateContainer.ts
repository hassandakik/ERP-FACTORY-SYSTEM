// Extracted from ./spGoldenCoastContainerOffloadRoutes.ts to keep that module under the source-size cap.
import type { Request, Response } from "express";

import { sendHttpError } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";

import {
  parseGoldenCoastPhase8ContainerInput,
  planGoldenCoastPhase8Funding,
} from "../../services/accounting/golden-coast-container-offload/goldenCoastContainerOffload";
import { requireSpCompany } from "./spHelpers";
import { actorFromRequest } from "./spGoldenCoastRouteSupport";
import { PHASE8_MAX_LINES, respondKnownError } from "../../services/sp/spGoldenCoastSupport";

import { createSpContainer } from "../../services/sp/createSpContainer";

export async function handleCreateContainer(req: Request, res: Response): Promise<void> {
  let companyId: number | null = null;
  try {
    companyId = await requireSpCompany(req, res);
    if (!companyId) return;
    const selectedCompany = companyId;
    const containerInput = parseGoldenCoastPhase8ContainerInput({
      companyId: selectedCompany,
      body: req.body,
      maxLines: PHASE8_MAX_LINES,
    });
    const plan = planGoldenCoastPhase8Funding(containerInput);
    const actor = actorFromRequest(req);

    const result = await createSpContainer({ selectedCompany, containerInput, plan, actor });
    res.json(result);
  } catch (error) {
    if (respondKnownError(res, error)) return;
    logger.error("Golden Coast Phase 8 container funding failed", { companyId, error });
    sendHttpError(res, error);
  }
}
