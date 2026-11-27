import type { Express, Request, Response } from "express";
import { requireAuth, requireRole } from "../../auth";
import { getOperationalHealthSnapshot } from "../../services/operations/operationalHealthService";
import { buildOperationalDiagnosticReport } from "../../services/operations/operationalDiagnosticReport";
import { getReadMicrocacheStats } from "../performance/readMicrocache";

/**
 * Read-only operational monitoring endpoint. It exposes aggregate process,
 * request, database-pool, bandwidth/integrity event, cache, and threshold information.
 * It never returns request bodies, cookies, authorization headers, SQL text, or
 * bound database parameters.
 */
export function registerOperationalMonitoringRoutes(app: Express): void {
  app.get(
    "/api/admin/operational-monitoring",
    requireAuth,
    requireRole("Admin", "Owner"),
    (_req: Request, res: Response) => {
      const snapshot = getOperationalHealthSnapshot();
      res.setHeader("Cache-Control", "private, no-store");
      res.status(200).json({
        ...snapshot,
        diagnosticReport: buildOperationalDiagnosticReport(snapshot),
        readMicrocache: getReadMicrocacheStats(),
      });
    }
  );
}
