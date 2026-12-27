/**
 * factoryDispatchBatchRoutes: DispatchReport endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express, Request, Response } from "express";
import { sendHttpError } from "../../../lib/httpHandlers";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { parseId } from "../../../lib/parseId";
import { sql } from "drizzle-orm";
import { getCompanyId } from "./_helpers";
import { resultRows } from "../../../lib/queryResult";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import { loadDispatchSummary } from "../../../services/factory/dispatch-batches/loadDispatchSummary";

export function registerDispatchReportRoutes(app: Express) {
  // ── GET /api/factory/dispatch-reports/summary ──────────────────────────────
  // Summary counts for the dispatch reports dashboard
  app.get("/api/factory/dispatch-reports/summary", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = getCompanyId(req);
      if (!companyId) return sendNoCompanySelected(res);

      res.json(await loadDispatchSummary(companyId));
    } catch (err: unknown) {
      sendHttpError(res, err);
    }
  });

  // ── GET /api/factory/dispatch-batches/:id/audit ───────────────────────────
  // Full scan history for a batch including removed scans
  app.get("/api/factory/dispatch-batches/:id/audit", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = getCompanyId(req);
      if (!companyId) return sendNoCompanySelected(res);
      const batchId = parseId(req.params.id);
      if (batchId === null) return res.status(400).json({ message: "Invalid id" });

      const rows = await db.execute(sql`
        SELECT
          sc.id,
          sc.truck_ride_id AS "truckRideId",
          tr.ride_number AS "rideNumber",
          sc.bale_id AS "baleId",
          sc.bale_reference AS "baleReference",
          sc.article_code AS "articleCode",
          sc.product_name AS "productName",
          sc.weight_kg AS "weightKg",
          sc.price_used AS "priceUsed",
          sc.amount,
          sc.scanned_by AS "scannedBy",
          sc.scanned_at AS "scannedAt",
          sc.removed_at AS "removedAt",
          sc.removal_reason AS "removalReason"
        FROM customer_dispatch_bale_scans sc
        LEFT JOIN customer_dispatch_truck_rides tr ON tr.id = sc.truck_ride_id
        WHERE sc.batch_id = ${batchId} AND sc.company_id = ${companyId}
        ORDER BY sc.scanned_at DESC
      `);

      res.json(resultRows(rows));
    } catch (err: unknown) {
      sendHttpError(res, err);
    }
  });
}
