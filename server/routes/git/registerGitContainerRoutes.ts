// Extracted from ./gitReportRoutes.ts
import type { Express, Request, Response } from "express";
import { logger } from "../../lib/logger";
import { requireAuth, requireRole } from "../../auth";
import {
  resolveGitCompanyScope,
  fetchActiveContainers,
  loadCompanyNames,
  enrichContainers,
} from "../../lib/gitHelpers";
import type { EnrichedContainer } from "../../lib/gitHelpers";
import { withGitContainerReadScope } from "../../lib/gitHelpersHelpers";
import { sendHttpError, UNEXPECTED_FAILURE } from "../../lib/httpHandlers";

const loadContainerWithNames = (companyIds: number[], containerId: number) =>
  Promise.all([
    fetchActiveContainers(companyIds, { includeOffloaded: true, containerId }),
    loadCompanyNames(companyIds),
  ]);

export function registerGitContainerRoutes(
  app: Express,
  handleGitListing: (
    req: Request,
    res: Response,
    preFilter?: (rows: EnrichedContainer[]) => EnrichedContainer[]
  ) => Promise<void>
) {
  /**
   * GET /api/git/containers
   *
   * All active containers (OTW / Sea / At Port / Left Dar / At Border /
   * In Transit / Arrived) with computed fields attached.
   *
   * Access: Admin / Owner / Developer / ERP Tester / View Only, restricted to explicit company memberships
   * Query:  companyId, allCompanies, status, transporter, agent, location,
   *         search/q, docsReady, delayed, overdue
   *
   * Response (single):
   *   { asOf, mode:"single", companyId, companyName, total, containers:[...] }
   * Response (all):
   *   { asOf, mode:"all", total, containers:[...] }
   *
   * Each container includes:
   *   all original DB fields + companyName + maxOffloadDate + daysDelayed
   *   + docsReadyNotSent + isOverdue
   *
   * Read-only. No mutations.
   */
  app.get(
    "/api/git/containers",
    requireAuth,
    requireRole("Admin", "Owner", "ERP Tester", "View Only", "Create Only"),
    (req, res) => handleGitListing(req, res)
  );

  app.get(
    "/api/git/containers/:id",
    requireAuth,
    requireRole("Admin", "Owner", "ERP Tester", "View Only", "Create Only"),
    async (req, res, next) => {
      // Pass through literal sub-paths (e.g. import-template.xlsx) to later handlers.
      if (!/^-?\d+$/.test(req.params.id)) return next();
      try {
        const containerId = Number.parseInt(req.params.id, 10);
        if (!Number.isSafeInteger(containerId) || containerId === 0) {
          return res.status(400).json({ message: "Invalid container ID" });
        }
        const userId: string = (req.user as { id: string }).id;
        const role = String(req.session?.currentRole ?? (req.user as { role: unknown }).role ?? "");
        const sessionCompanyId: number | undefined = req.session?.currentCompanyId;
        const scope = await resolveGitCompanyScope(
          userId,
          role,
          req.query as Record<string, string | undefined>,
          sessionCompanyId
        );
        if ("error" in scope) return res.status(scope.status).json({ message: scope.error, code: scope.code });
        const companyIds = scope.mode === "all" ? scope.companyIds : [scope.companyId];
        const [rows, scopeNameMap] = await withGitContainerReadScope(scope, () =>
          loadContainerWithNames(companyIds, containerId)
        );
        // A linked container retains its parent's companyId even when requested
        // through a destination company; preserve the parent name in the detail.
        const ownerIds = [...new Set(rows.map((row) => row.companyId))].filter(
          (id) => Number.isInteger(id) && !(id in scopeNameMap)
        );
        const ownerNameMap =
          ownerIds.length > 0 ? await withGitContainerReadScope(scope, () => loadCompanyNames(ownerIds)) : {};
        const nameMap = { ...scopeNameMap, ...ownerNameMap };
        const container = enrichContainers(rows, nameMap)[0];
        if (!container) return res.status(404).json({ message: "Container not found" });
        res.setHeader("Cache-Control", "private, max-age=15, stale-while-revalidate=15");
        return res.json(container);
      } catch (err) {
        logger.error("[gitRoutes] container detail error:", { error: err });
        return sendHttpError(res, err, UNEXPECTED_FAILURE);
      }
    }
  );
}
