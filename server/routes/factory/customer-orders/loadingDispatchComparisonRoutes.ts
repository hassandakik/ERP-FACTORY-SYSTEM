/**
 * Phase 4 read-only reconciliation endpoints for Factory truck dispatches.
 * The current loading's bale IDs are authoritative for the overall expected
 * set. Per-trip expectations come exclusively from explicitly assigned
 * article/exact-bale plan rows (priority allocation is Phase 5).
 */
import type { Express, Request, Response } from "express";
import { sql } from "drizzle-orm";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { getFactoryAccessState } from "../../../lib/factoryAccessControl";
import { parseId } from "../../../lib/parseId";
import { logger } from "../../../lib/logger";
import { compareFactoryLoadingDispatch } from "../../../services/factory/customer-orders/loading-dispatch-order-reconciliation-data/loadingDispatchComparison";
import { sendHttpError } from "../../../lib/httpHandlers";
import {
  loadFactoryLoadingDispatchComparisonSnapshot,
  loadingAccess,
} from "../../../services/factory/customer-orders/loadingDispatchComparisonData";

async function respondWithComparison(req: Request, res: Response, tripScoped: boolean) {
  const state = await getFactoryAccessState(req);
  if (!state) return res.status(403).json({ message: "Factory access context unavailable" });
  const orderId = parseId(req.params.id);
  if (orderId === null) return res.status(400).json({ message: "Invalid loading order" });
  const dispatchId = tripScoped ? parseId(req.params.dispatchId) : null;
  if (tripScoped && dispatchId === null) return res.status(400).json({ message: "Invalid dispatch" });

  try {
    const companyId = state.companyId;
    // Every table read occurs within one stable read-only snapshot. This
    // prevents counters and missing-reference lists disagreeing mid-scan.
    const snapshot = await db.transaction(async (tx) => {
      await tx.execute(sql`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY`);
      return loadFactoryLoadingDispatchComparisonSnapshot(tx, companyId, orderId, dispatchId ?? undefined);
    });

    if (!snapshot) return res.status(404).json({ message: "Loading order not found in this company" });
    if ("notFoundTrip" in snapshot) return res.status(404).json({ message: "Dispatch not found for this loading" });

    const comparison = compareFactoryLoadingDispatch({
      loaded: snapshot.loaded,
      scans: snapshot.scans,
      // No truck-specific expectations: Pending Loading is the only source
      // for the final order-wide comparison.
      expectedBales: [],
      expectedArticles: [],
      trips: snapshot.trips,
      ...(tripScoped ? { selectedDispatchId: String(dispatchId) } : {}),
    });
    return res.json({
      orderId,
      containerNumber: snapshot.order.containerNumber ?? null,
      loadingStatus: snapshot.order.status,
      generatedAt: new Date().toISOString(),
      ...comparison,
    });
  } catch (error) {
    logger.error("Error comparing Factory truck dispatch verification", { error });
    return sendHttpError(res, error, { message: "Unable to compare this loading and its truck trips" });
  }
}

export function registerFactoryLoadingDispatchComparisonRoutes(app: Express): void {
  // IMPORTANT: register before /:dispatchId in loadingDispatchRoutes.
  app.get("/api/factory/customer-orders/:id/loading-dispatches/comparison", requireAuth, loadingAccess, (req, res) => {
    void respondWithComparison(req, res, false);
  });

  app.get(
    "/api/factory/customer-orders/:id/loading-dispatches/:dispatchId/comparison",
    requireAuth,
    loadingAccess,
    (req, res) => {
      void respondWithComparison(req, res, true);
    }
  );
}
