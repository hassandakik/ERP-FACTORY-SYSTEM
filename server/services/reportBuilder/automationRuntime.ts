import {
  createTenantDatabaseScope,
  getDatabaseScopeRuntimeContext,
  runWithDatabaseScopeRuntimeContext,
} from "../security/databaseScopeRuntimeContext";
import { getCompanyRequestRuntimeContext } from "../security/companyRequestRuntimeContext";
import { automationPrincipals, type AutomationPrincipal } from "./automationPolicy";
import { automationEnabled, configuredAutomationPolicy, resolveApprovedReportSender } from "./automationGrant";
import { makeReportWorkerGrant, checkPilotCompany } from "./reportGrant";
import { reportApiStore } from "./reportApiStorage";
import { runReportPrincipalTick } from "./scheduledWorker";
import { runReportDeliveryTick } from "./deliveryWorker";
import { reconcileReportDeliveryStatuses } from "./deliveryStatus";
import { sweepExpiredReportArtifacts } from "./archiveRetention";
import { TemplateError } from "./templateAccess";

let running = false;
let cursor = "";
const retentionCursors = new Map<number, string>();
const retentionTimes = new Map<number, number>();
const key = (p: AutomationPrincipal) => String(p.companyId).padStart(10, "0") + ":" + p.principalUserId;

/** Config-based discovery avoids a global table scan or a maintenance-role
 * bypass. Every principal is re-resolved and reauthorized inside its own scope.
 * A rotating stable cursor prevents the first owners from monopolizing ticks.
 */
export async function runConfiguredReportAutomation() {
  const result = { principals: 0, queued: 0, validated: 0, accepted: 0, delivered: 0, removed: 0, errors: 0 };
  if (running || (!automationEnabled("scheduler") && !automationEnabled("delivery"))) return result;
  if (getDatabaseScopeRuntimeContext()?.kind === "tenant" || getCompanyRequestRuntimeContext()) {
    throw new TemplateError("FORBIDDEN", "Report automation cannot elevate a request scope");
  }
  running = true;
  const signal = AbortSignal.timeout(120000);
  try {
    const policy = await configuredAutomationPolicy();
    const principals = automationPrincipals(policy);
    if (!principals.length) return result;
    let page = principals.filter((p) => key(p) > cursor).slice(0, 20);
    if (!page.length) page = principals.slice(0, 20);
    const store = await reportApiStore();
    const adapter = { resolveSender: resolveApprovedReportSender };
    for (const candidate of page) {
      if (signal.aborted || (!automationEnabled("scheduler") && !automationEnabled("delivery"))) break;
      cursor = key(candidate);
      try {
        const fresh = automationPrincipals(await configuredAutomationPolicy()).find((p) => key(p) === key(candidate));
        if (!fresh) continue;
        const scope = createTenantDatabaseScope(fresh.companyId, fresh.sourceCompanyIds, "authorized-companies");
        await runWithDatabaseScopeRuntimeContext(scope, async () => {
          const grant = await makeReportWorkerGrant(fresh.principalUserId, fresh.companyId);
          result.principals++;
          if (automationEnabled("scheduler")) {
            const generated = await runReportPrincipalTick(grant, store, signal);
            result.queued += generated.queued;
            result.validated += generated.validated;
            result.errors += generated.failed;
          }
          if (automationEnabled("delivery") && !signal.aborted) {
            const sent = await runReportDeliveryTick(grant, store, adapter, signal);
            result.accepted += sent.accepted;
            result.errors += sent.errors;
            const receipts = await reconcileReportDeliveryStatuses(grant, adapter, signal);
            result.delivered += receipts.delivered;
          }
          if (
            automationEnabled("scheduler") &&
            !signal.aborted &&
            Date.now() - (retentionTimes.get(fresh.companyId) ?? 0) >= 3600000
          ) {
            const canMaintainArchive = async (id: number) => {
              const current = await configuredAutomationPolicy();
              return (
                id === fresh.companyId &&
                automationEnabled("scheduler") &&
                current.owners.some(
                  (owner) =>
                    owner.companyId === id &&
                    owner.maintenance &&
                    owner.grants.some(
                      (rule) =>
                        rule.principalUserId === fresh.principalUserId && Date.parse(rule.expiresAt) > Date.now()
                    )
                ) &&
                (await checkPilotCompany(fresh.principalUserId, id))
              );
            };
            if (await canMaintainArchive(fresh.companyId)) {
              const cleaned = await sweepExpiredReportArtifacts(
                { actorId: fresh.principalUserId, canMaintainArchive },
                store,
                retentionCursors.get(fresh.companyId)
              );
              result.removed += cleaned.removed;
              result.errors += cleaned.failed;
              if (cleaned.next) retentionCursors.set(fresh.companyId, cleaned.next);
              else retentionCursors.delete(fresh.companyId);
              retentionTimes.set(fresh.companyId, Date.now());
            }
          }
        });
      } catch {
        result.errors++;
      }
    }
    const ids = new Set(principals.map((p) => p.companyId));
    for (const id of retentionTimes.keys())
      if (!ids.has(id)) {
        retentionTimes.delete(id);
        retentionCursors.delete(id);
      }
    return result;
  } finally {
    running = false;
  }
}
