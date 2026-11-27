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
    (req: Request, res: Response) => {
      const snapshot = getOperationalHealthSnapshot();
      const diagnosticReport = buildOperationalDiagnosticReport(snapshot, req.session.currentCompanyId);
      res.setHeader("Cache-Control", "private, no-store");
      if (req.query.format === "diagnostic") {
        return res.status(200).json({ diagnosticReport });
      }
      res.status(200).json({
        ...snapshot,
        diagnosticReport,
        readMicrocache: getReadMicrocacheStats(),
      });
    }
  );
}
