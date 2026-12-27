import type { Express, Request, Response } from "express";
import { sql } from "drizzle-orm";
import { spStockMovements } from "@shared/schema";
import { requireAuth, requireRole } from "../../../auth";
import { db } from "../../../db";
import { releaseDebtEnglish } from "../../../i18n/finalCloseoutEnglish";
import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { privilegedMutationRateLimit, privilegedReadRateLimit } from "../../../middleware/privilegedEndpointSecurity";
import { GoldenCoastPhase4CutoverError } from "../../../services/accounting/golden-coast/goldenCoastCutoverFifo";
import { requireSpCompany } from "../spHelpers";
import { validateRequest } from "../../../lib/validateRequest";
import { guardLegacyGoldenCoastMutation } from "./spGoldenCoastCutoverFifoRoutesHelpers";
import { isGoldenCoastCompany } from "../../../services/sp/golden-coast-cutover-fifo/spGoldenCoastCutoverFifoHelpers";
import {
  loadSnapshotState,
  respondKnownError,
  phase4RequestBudget,
  phase4CutoverFifoInput,
} from "../../../services/sp/golden-coast-cutover-fifo/goldenCoastCutoverSnapshot";

async function handleStatus(req: Request, res: Response): Promise<void> {
  try {
    const companyId = await requireSpCompany(req, res);
    if (!companyId) return;
    if (!(await isGoldenCoastCompany(db, companyId))) {
      res.status(409).json({
        code: "GC_PHASE4_NOT_CONFIGURED",
        message: releaseDebtEnglish("Golden Coast account setup is not configured."),
      });
      return;
    }
    res.json(await loadSnapshotState(db, companyId));
  } catch (error) {
    if (respondKnownError(res, error)) return;
    logger.error("Golden Coast Phase 4 FIFO status failed", { error });
    sendHttpError(res, error);
  }
}

async function handleCutover(req: Request, res: Response): Promise<void> {
  try {
    const companyId = await requireSpCompany(req, res);
    if (!companyId) return;
    const result = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`golden-coast-phase4-cutover:${companyId}`}))`);
      if (!(await isGoldenCoastCompany(tx, companyId))) {
        throw new GoldenCoastPhase4CutoverError("Golden Coast account setup is not configured");
      }
      const state = await loadSnapshotState(tx, companyId);
      if (state.posted) return { ...state, replayed: true };
      if (!state.canPost || !state.plan) {
        throw new GoldenCoastPhase4CutoverError(state.blockers.join(" ") || "Cutover FIFO is not ready");
      }
      const inserted = [];
      for (const movement of state.plan.movements) {
        const [row] = await tx.insert(spStockMovements).values(movement).returning();
        inserted.push(row);
      }
      return { ...(await loadSnapshotState(tx, companyId)), inserted, replayed: false };
    });
    res.json(result);
  } catch (error) {
    if (respondKnownError(res, error)) return;
    logger.error("Golden Coast Phase 4 FIFO cutover failed", { error });
    sendHttpError(res, error);
  }
}

export function registerSpGoldenCoastPhase4CutoverFifoRoutes(app: Express): void {
  // The SP access-control middleware is registered before this module. Intercept the
  // exact superseded Golden Coast mutation shapes without registering shadow routes,
  // so non-Golden-Coast Supplier Partner companies retain their existing handlers.
  app.use("/api/sp", (req, res, next) => void guardLegacyGoldenCoastMutation(req, res, next));

  app.get(
    "/api/sp/golden-coast/phase4/cutover-fifo/status",
    privilegedReadRateLimit,
    requireAuth,
    requireRole("Admin"),
    (req, res) => void handleStatus(req, res)
  );
  // `cutover` activates SP migration confirmation, reason and idempotency-key enforcement.
  app.post(
    "/api/sp/golden-coast/phase4/cutover-fifo",
    privilegedMutationRateLimit,
    phase4RequestBudget,
    requireAuth,
    requireRole("Admin"),
    validateRequest(phase4CutoverFifoInput),
    (req, res) => void handleCutover(req, res)
  );
}
