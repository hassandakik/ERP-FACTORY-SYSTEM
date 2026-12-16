import {
  getDatabaseScopeRuntimeContext,
  createTenantDatabaseScope,
  runWithDatabaseScopeRuntimeContext,
} from "../../security/databaseScopeRuntimeContext";
import {
  listDueReportSchedules,
  enqueueScheduleOccurrence,
  listClaimableScheduledRuns,
  claimScheduledRun,
} from "../automation-grant/scheduledRunQueue";
import { generateClaimedReport } from "../report-generation/reportGeneration";
import { reportDateAt } from "../automation-grant/snapshotProvenance";
import { TemplateError } from "../templateAccess";
import type { ReportRunGrant } from "../automation-grant/runAccess";
import type { ReportPrivateStore } from "../automation-grant/generatedArtifact";
import { runReportDeliveryTick, type ReportDeliveryAdapter } from "./deliveryWorker";
import type { DeliveryGrant } from "../automation-grant/deliveryAccess";
export interface ScheduledPrincipal {
  companyId: number;
  principalUserId: string;
}
export interface ScheduledWorkerAdapter {
  // Trusted discovery returns only company/principal identifiers, never source rows.
  // Use a bounded, fair cursor or rotating batch across all eligible companies.
  discoverPrincipals(limit: number): Promise<readonly ScheduledPrincipal[]>;
  // Resolve current memberships and grants for this principal, never a stored
  // session or client-supplied company list. Null means revoked/unavailable.
  resolvePrincipal(
    principal: ScheduledPrincipal
  ): Promise<{ grant: ReportRunGrant; authorizedCompanyIds: readonly number[] } | null>;
  store: ReportPrivateStore;
  delivery?: ReportDeliveryAdapter;
}
function principalTotals() {
  return { queued: 0, validated: 0, blocked: 0, failed: 0 };
}
type PrincipalTotals = ReturnType<typeof principalTotals>;
async function enqueueDue(grant: ReportRunGrant, totals: PrincipalTotals, signal?: AbortSignal) {
  for (const schedule of await listDueReportSchedules(grant, new Date())) {
    if (signal?.aborted) break;
    try {
      if (await enqueueScheduleOccurrence(schedule, grant, new Date())) totals.queued++;
    } catch {
      totals.failed++;
    }
  }
}
async function generateDue(
  grant: ReportRunGrant,
  store: ReportPrivateStore,
  totals: PrincipalTotals,
  signal?: AbortSignal
) {
  for (const candidate of await listClaimableScheduledRuns(grant, new Date())) {
    if (signal?.aborted) break;
    try {
      const claim = await claimScheduledRun(candidate, grant, new Date());
      if (!claim) continue;
      const command = {
        templateId: candidate.templateId,
        versionId: candidate.versionId,
        mode: "scheduled" as const,
        reportingDate: reportDateAt(claim.scheduledFor, candidate.timezone),
        timezone: candidate.timezone,
      };
      const result = await generateClaimedReport(command, claim, grant, store, { signal });
      totals[result.state]++;
    } catch {
      totals.failed++;
    }
  }
}
export async function runReportPrincipalTick(grant: ReportRunGrant, store: ReportPrivateStore, signal?: AbortSignal) {
  const scope = getDatabaseScopeRuntimeContext();
  if (!scope || scope.kind !== "tenant") throw new TemplateError("FORBIDDEN", "Report worker tenant scope required");
  const totals = principalTotals();
  await enqueueDue(grant, totals, signal);
  await generateDue(grant, store, totals, signal);
  return totals;
}

function schedulerTotals() {
  return {
    principals: 0,
    ...principalTotals(),
    deliveriesAccepted: 0,
    deliveriesFailed: 0,
    deliveriesUncertain: 0,
    deliveriesBlocked: 0,
    deliveryErrors: 0,
  };
}
type SchedulerTotals = ReturnType<typeof schedulerTotals>;

async function runScopedPrincipal(
  adapter: ScheduledWorkerAdapter,
  principal: ScheduledPrincipal,
  totals: SchedulerTotals
) {
  const resolved = await adapter.resolvePrincipal(principal);
  if (!resolved || resolved.grant.actorId !== principal.principalUserId) {
    totals.failed++;
    return;
  }
  const scope = createTenantDatabaseScope(principal.companyId, resolved.authorizedCompanyIds, "authorized-companies");
  const result = await runWithDatabaseScopeRuntimeContext(scope, () =>
    runReportPrincipalTick(resolved.grant, adapter.store)
  );
  const deliveryAdapter = adapter.delivery;
  if (deliveryAdapter && typeof (resolved.grant as Partial<DeliveryGrant>).canDeliverReport === "function") {
    const delivery = await runWithDatabaseScopeRuntimeContext(scope, () =>
      runReportDeliveryTick(resolved.grant as DeliveryGrant, adapter.store, deliveryAdapter)
    );
    totals.deliveriesAccepted += delivery.accepted;
    totals.deliveriesFailed += delivery.failed;
    totals.deliveriesUncertain += delivery.uncertain;
    totals.deliveriesBlocked += delivery.blocked;
    totals.deliveryErrors += delivery.errors;
  }
  totals.principals++;
  totals.queued += result.queued;
  totals.validated += result.validated;
  totals.blocked += result.blocked;
  totals.failed += result.failed;
}

async function runDiscoveredPrincipals(adapter: ScheduledWorkerAdapter, totals: SchedulerTotals) {
  const principals = await adapter.discoverPrincipals(20);
  if (principals.length > 20) throw new Error("Report principal discovery limit exceeded");
  const seen = new Set<string>();
  for (const principal of principals) {
    const key = JSON.stringify([principal.companyId, principal.principalUserId]);
    if (seen.has(key)) continue;
    seen.add(key);
    try {
      await runScopedPrincipal(adapter, principal, totals);
    } catch {
      totals.failed++;
    }
  }
}
export function createReportSchedulerTick(adapter: ScheduledWorkerAdapter) {
  let active = false;
  return async () => {
    if (active || process.env.ENABLE_SCHEDULERS === "false" || process.env.REPORT_BUILDER_SCHEDULER_ENABLED !== "true")
      return null;
    if (getDatabaseScopeRuntimeContext()?.kind === "tenant")
      throw new TemplateError("FORBIDDEN", "Report scheduler cannot switch a request tenant");
    active = true;
    const totals = schedulerTotals();
    try {
      await runDiscoveredPrincipals(adapter, totals);
      return totals;
    } finally {
      active = false;
    }
  };
}
