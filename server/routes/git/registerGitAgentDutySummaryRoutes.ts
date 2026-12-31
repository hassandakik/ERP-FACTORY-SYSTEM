// Extracted from ./gitReportRoutes.ts
import type { Express } from "express";
import { logger } from "../../lib/logger";
import { requireAuth, requireRole } from "../../auth";
import {
  fetchActiveContainers,
  resolveGitCompanyScope,
  loadCompanyNames,
  type RawContainerRow,
} from "../../lib/gitHelpers";
import { withGitContainerReadScope } from "../../lib/gitHelpersHelpers";
import { buildAgentsForCompany } from "./_helpers";
import { loadAgentCardEntries } from "../../services/git/loadAgentCardEntries";
import { sendHttpError, UNEXPECTED_FAILURE } from "../../lib/httpHandlers";

/** One section per company of the group report, in company order. */
async function agentsByCompany(companyIds: number[]) {
  const [nameMap, active, entriesOf] = await Promise.all([
    loadCompanyNames(companyIds),
    fetchActiveContainers(companyIds),
    loadAgentCardEntries(companyIds),
  ]);
  const byCompany = new Map<number, RawContainerRow[]>();
  const reportCompanies = new Set(companyIds);
  for (const row of active) {
    // A linked physical container appears once, in its destination if
    // that destination is included in this authorized group report.
    const companyId = row.linkedDestinationCompanyIds?.find((id) => reportCompanies.has(id)) ?? row.companyId;
    if (!reportCompanies.has(companyId)) continue;
    const group = byCompany.get(companyId) ?? [];
    group.push(row);
    byCompany.set(companyId, group);
  }
  const sections = await Promise.all(
    companyIds.map(async (companyId) => ({
      companyId,
      companyName: nameMap[companyId] ?? `Company ${companyId}`,
      agents: (await buildAgentsForCompany(companyId, byCompany.get(companyId) ?? [])).map((agent) => ({
        ...agent,
        ...entriesOf(companyId, agent.agentName),
      })),
    }))
  );
  sections.sort((left, right) => left.companyId - right.companyId);
  return sections;
}

export function registerGitAgentDutySummaryRoutes(app: Express) {
  /**
   * GET /api/git/agent-duty-summary
   *
   * Returns per-agent FIFO balance allocation for the Agent/Duty report.
   *
   * Access:
   *   Admin / Owner / Developer / ERP Tester / View Only → explicitly assigned companies only
   *   Owner              → only companies in user_company_roles
   *   Manager / POS / Normal User → 403
   *
   * Query params:
   *   companyId=<n>       single explicitly assigned company
   *   allCompanies=true   all accessible companies, grouped response
   *   (none)              falls back to session company — backward-compatible
   *
   * Response shapes:
   *   mode "single": { asOf, mode, companyId, companyName, agents: [...] }
   *   mode "all":    { asOf, mode, companies: [{ companyId, companyName, agents }] }
   *                  where each agent also carries its note, adjustments and prepaidContainerIds
   *
   * Read-only. No vouchers, containers, or accounting records are modified.
   */
  app.get(
    "/api/git/agent-duty-summary",
    requireAuth,
    requireRole("Admin", "Owner", "ERP Tester", "View Only", "Create Only"),
    async (req, res) => {
      try {
        const userId = String((req.user as { id: unknown }).id);
        const role = String(req.session?.currentRole ?? (req.user as { role: unknown }).role ?? "");
        const sessionCompanyId: number | undefined = req.session?.currentCompanyId;
        const scope = await resolveGitCompanyScope(
          userId,
          role,
          req.query as Record<string, string | string[] | undefined>,
          sessionCompanyId
        );
        if ("error" in scope) {
          return res.status(scope.status).json({ message: scope.error, code: scope.code });
        }

        const asOf = new Date().toISOString();
        if (scope.mode === "all") {
          const sections = await withGitContainerReadScope(scope, () => agentsByCompany(scope.companyIds));
          return res.json({ asOf, mode: "all", companies: sections });
        }

        const nameMap = await loadCompanyNames([scope.companyId]);
        return res.json({
          asOf,
          mode: "single",
          companyId: scope.companyId,
          companyName: nameMap[scope.companyId] ?? `Company ${scope.companyId}`,
          agents: await buildAgentsForCompany(scope.companyId),
        });
      } catch (err) {
        logger.error("[gitRoutes] agent-duty-summary error:", { error: err });
        return sendHttpError(res, err, { ...UNEXPECTED_FAILURE, code: "GIT_REPORT_FAILED" });
      }
    }
  );
}
