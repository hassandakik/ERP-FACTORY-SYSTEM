// Extracted from ./gitReportRoutes.ts
import { withGitContainerReadScope } from "../../lib/gitHelpersHelpers";
import type { Express, Request, Response } from "express";
import { logger } from "../../lib/logger";
import { requireAuth, requireRole } from "../../auth";
import {
  resolveGitCompanyScope,
  fetchActiveContainers,
  loadCompanyNames,
  enrichContainers,
  applyGitFilters,
  buildSummary,
} from "../../lib/gitHelpers";
import type { GitFilterQuery, EnrichedContainer } from "../../lib/gitHelpers";
import { sendHttpError, UNEXPECTED_FAILURE } from "../../lib/httpHandlers";

const activeContainersWithNames = (companyIds: number[]) =>
  Promise.all([fetchActiveContainers(companyIds), loadCompanyNames(companyIds)]);

export function registerGitSummaryRoutes(
  app: Express,
  handleGitListing: (
    req: Request,
    res: Response,
    preFilter?: (rows: EnrichedContainer[]) => EnrichedContainer[]
  ) => Promise<void>
) {
  /**
   * GET /api/git/summary
   *
   * Aggregate counts over active containers (same scope + filter logic as
   * /api/git/containers, but returns stats instead of raw rows).
   *
   * Response (single):
   *   { asOf, mode:"single", companyId, companyName, summary:{...} }
   * Response (all):
   *   { asOf, mode:"all", summary:{...}, byCompany:[{companyId,companyName,summary}] }
   *
   * summary fields: total, byStatus, delayed, overdue, docsReadyNotSent,
   *                 withTruck, withoutTruck
   *
   * Read-only. No mutations.
   */
  app.get(
    "/api/git/summary",
    requireAuth,
    requireRole("Admin", "Owner", "ERP Tester", "View Only", "Create Only"),
    async (req, res) => {
      try {
        const userId: string = (req.user as { id: string }).id;
        const role = String(req.session?.currentRole ?? (req.user as { role: unknown }).role ?? "");
        const sessionCompanyId: number | undefined = req.session?.currentCompanyId;

        const scope = await resolveGitCompanyScope(
          userId,
          role,
          req.query as Record<string, string | undefined>,
          sessionCompanyId
        );
        if ("error" in scope) {
          return res.status(scope.status).json({ message: scope.error, code: scope.code });
        }

        const companyIds = scope.mode === "all" ? scope.companyIds : [scope.companyId];

        const [raw, nameMap] = await withGitContainerReadScope(scope, () => activeContainersWithNames(companyIds));

        const enriched = enrichContainers(raw, nameMap);
        const filtered = applyGitFilters(enriched, req.query as GitFilterQuery);
        const asOf = new Date().toISOString();

        if (scope.mode === "all") {
          // Overall + per-company breakdown
          const overall = buildSummary(filtered);

          const byCompany = companyIds.map((cid) => ({
            companyId: cid,
            companyName: nameMap[cid] ?? `Company ${cid}`,
            summary: buildSummary(filtered.filter((r) => r.companyId === cid)),
          }));

          return res.json({
            asOf,
            mode: "all",
            summary: overall,
            byCompany,
          });
        }

        const companyName = nameMap[scope.companyId] ?? `Company ${scope.companyId}`;
        return res.json({
          asOf,
          mode: "single",
          companyId: scope.companyId,
          companyName,
          summary: buildSummary(filtered),
        });
      } catch (err) {
        logger.error("[gitRoutes] summary error:", { error: err });
        return sendHttpError(res, err, UNEXPECTED_FAILURE);
      }
    }
  );

  /**
   * GET /api/git/at-port
   *
   * Active containers whose status is exactly "At Port".
   * All query params from /api/git/containers are supported on top of the
   * pre-filter (e.g. ?agent=NAHLI further narrows within At Port containers).
   *
   * Read-only. No mutations.
   */
  app.get(
    "/api/git/at-port",
    requireAuth,
    requireRole("Admin", "Owner", "ERP Tester", "View Only", "Create Only"),
    (req, res) => handleGitListing(req, res, (rows) => rows.filter((r) => r.status === "At Port"))
  );
}
