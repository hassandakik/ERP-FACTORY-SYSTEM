import type { Express } from "express";
import { requireAuth, requireRole } from "../../auth";
import { sendHttpError } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { privilegedConcurrencyLimit, privilegedReadRateLimit } from "../../middleware/privilegedEndpointSecurity";
import { buildImportCycleDiagnostics } from "../../services/debug/importCycleDiagnosticAnalysis";
import { collectImportCycleBalanceSnapshot } from "../../services/debug/importCycleDiagnosticFoundation";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

const importCycleDiagnosticConcurrency = privilegedConcurrencyLimit({
  scope: "import-cycle-diagnostic",
  maxConcurrent: 1,
});

export function registerImportCycleDiagnosticRoutes(app: Express) {
  app.get(
    "/api/debug/import-cycle",
    requireAuth,
    requireRole("Admin"),
    privilegedReadRateLimit,
    importCycleDiagnosticConcurrency,
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) {
          return sendNoCompanySelected(res);
        }

        const snapshot = await collectImportCycleBalanceSnapshot(companyId);
        const diagnostics = await buildImportCycleDiagnostics(companyId, snapshot);
        res.json(diagnostics);
      } catch (error: unknown) {
        logger.error("Import cycle diagnostics error:", { error });
        sendHttpError(res, error);
      }
    }
  );
}
