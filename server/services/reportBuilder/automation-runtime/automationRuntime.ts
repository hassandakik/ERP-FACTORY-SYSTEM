import {
  createTenantDatabaseScope,
  getDatabaseScopeRuntimeContext,
  runWithDatabaseScopeRuntimeContext,
} from "../../security/databaseScopeRuntimeContext";
import { getCompanyRequestRuntimeContext } from "../../security/companyRequestRuntimeContext";
import { automationPrincipals, type AutomationPrincipal } from "../automation-grant/automationPolicy";
import { automationEnabled, configuredAutomationPolicy, resolveApprovedReportSender } from "../automation-grant/automationGrant";
import { makeReportWorkerGrant, checkPilotCompany } from "../report-grant/reportGrant";
import { reportApiStore } from "../reportApiStorage";
import { runReportPrincipalTick } from "./scheduledWorker";
import { runReportDeliveryTick } from "./deliveryWorker";
import { reconcileReportDeliveryStatuses } from "./deliveryStatus";
import { sweepExpiredReportArtifacts } from "./archiveRetention";
import { TemplateError } from "../templateAccess";

let running = false;
let cursor = "";
const retentionCursors = new Map<number, string>();
const retentionTimes = new Map<number, number>();
const key = (p: AutomationPrincipal) => String(p.companyId).padStart(10, "0") + ":" + p.principalUserId;
const automationActive = () => automationEnabled("scheduler") || automationEnabled("delivery");
const emptyTotals = () => ({
  principals: 0,
  queued: 0,
  validated: 0,
  accepted: 0,
  delivered: 0,
  removed: 0,
  errors: 0,
});
type AutomationTotals = ReturnType<typeof emptyTotals>;
type ArchiveStore = Awaited<ReturnType<typeof reportApiStore>>;
interface AutomationContext {
  store: ArchiveStore;
  signal: AbortSignal;
  totals: AutomationTotals;
}
const adapter = { resolveSender: resolveApprovedReportSender };

async function maintenanceAuthorized(principal: AutomationPrincipal, companyId: number): Promise<boolean> {
  if (companyId !== principal.companyId || !automationEnabled("scheduler")) return false;
  const current = await configuredAutomationPolicy();
  const owner = current.owners.find((item) => item.companyId === companyId);
  if (!owner?.maintenance) return false;
  const approved = owner.grants.some(
    (rule) => rule.principalUserId === principal.principalUserId && Date.parse(rule.expiresAt) > Date.now()
  );
  return approved && (await checkPilotCompany(principal.principalUserId, companyId));
}
async function maintainPrincipalArchive(principal: AutomationPrincipal, context: AutomationContext): Promise<void> {
  if (!automationEnabled("scheduler") || context.signal.aborted) return;
  if (Date.now() - (retentionTimes.get(principal.companyId) ?? 0) < 3600000) return;
  const canMaintainArchive = (id: number) => maintenanceAuthorized(principal, id);
  if (!(await canMaintainArchive(principal.companyId))) return;
  const cleaned = await sweepExpiredReportArtifacts(
    { actorId: principal.principalUserId, canMaintainArchive },
    context.store,
    retentionCursors.get(principal.companyId)
  );
  context.totals.removed += cleaned.removed;
  context.totals.errors += cleaned.failed;
  if (cleaned.next) retentionCursors.set(principal.companyId, cleaned.next);
  else retentionCursors.delete(principal.companyId);
  retentionTimes.set(principal.companyId, Date.now());
}
async function runAuthorizedPrincipal(principal: AutomationPrincipal, context: AutomationContext): Promise<void> {
  const grant = await makeReportWorkerGrant(principal.principalUserId, principal.companyId);
  context.totals.principals++;
  if (automationEnabled("scheduler")) {
    const generated = await runReportPrincipalTick(grant, context.store, context.signal);
    context.totals.queued += generated.queued;
    context.totals.validated += generated.validated;
    context.totals.errors += generated.failed;
  }
  if (automationEnabled("delivery") && !context.signal.aborted) {
    const sent = await runReportDeliveryTick(grant, context.store, adapter, context.signal);
    context.totals.accepted += sent.accepted;
    context.totals.errors += sent.errors;
    const receipts = await reconcileReportDeliveryStatuses(grant, adapter, context.signal);
    context.totals.delivered += receipts.delivered;
  }
  await maintainPrincipalArchive(principal, context);
}
async function resolveAndRunPrincipal(candidate: AutomationPrincipal, context: AutomationContext): Promise<void> {
  try {
    const fresh = automationPrincipals(await configuredAutomationPolicy()).find((p) => key(p) === key(candidate));
    if (!fresh) return;
    const scope = createTenantDatabaseScope(fresh.companyId, fresh.sourceCompanyIds, "authorized-companies");
    await runWithDatabaseScopeRuntimeContext(scope, () => runAuthorizedPrincipal(fresh, context));
  } catch {
    context.totals.errors++;
  }
}
function pruneRetentionCursors(principals: AutomationPrincipal[]): void {
  const ids = new Set(principals.map((p) => p.companyId));
  for (const id of retentionTimes.keys()) {
    if (ids.has(id)) continue;
    retentionTimes.delete(id);
    retentionCursors.delete(id);
  }
}

/** Config discovery never elevates an HTTP request. Re-resolve every principal in
 * its own scope, using a rotating bounded page so the first owner cannot starve others.
 */
export async function runConfiguredReportAutomation() {
  const totals = emptyTotals();
  if (running || !automationActive()) return totals;
  if (getDatabaseScopeRuntimeContext()?.kind === "tenant" || getCompanyRequestRuntimeContext())
    throw new TemplateError("FORBIDDEN", "Report automation cannot elevate a request scope");
  running = true;
  try {
    const principals = automationPrincipals(await configuredAutomationPolicy());
    if (!principals.length) return totals;
    const remaining = principals.filter((p) => key(p) > cursor);
    const page = (remaining.length ? remaining : principals).slice(0, 20);
    const context = { store: await reportApiStore(), signal: AbortSignal.timeout(120000), totals };
    for (const candidate of page) {
      if (context.signal.aborted || !automationActive()) break;
      cursor = key(candidate);
      await resolveAndRunPrincipal(candidate, context);
    }
    pruneRetentionCursors(principals);
    return totals;
  } finally {
    running = false;
  }
}
