import { and, eq } from "drizzle-orm";
import { db } from "../../../db";
import { companies, users, userCompanyRoles, userLocations } from "@shared/schema";
import { REPORT_SOURCE_IDS, REPORT_ACCOUNT_KINDS } from "@shared/reportBuilder/dataSources";
import { getDatabaseScopeRuntimeContext } from "../../security/databaseScopeRuntimeContext";
import { getCompanyRequestRuntimeContext } from "../../security/companyRequestRuntimeContext";
import { pilotMembershipAllowed, reportBuilderEnabled } from "./pilotPolicy";
import { isReportPilotRole, REPORT_BUILDER_USE_PERMISSION } from "@shared/reportBuilder/pilotRoles";
import { loadNamedPermissions } from "../../security/namedPermissionService";
import { TemplateError } from "../templateAccess";
import { reportApiStore } from "../reportApiStorage";
import { downloadGeneratedReport } from "../report-run-read/reportRunRead";
import { createAutomationAccess, configuredAutomationPolicy } from "../automation-grant/automationGrant";
import { automationPrincipals } from "../automation-grant/automationPolicy";
import type { DeliveryGrant } from "../automation-grant/deliveryAccess";
import type { AccountPickerGrant } from "../shared/accountPickerAccess";
import type { ScheduleGrant } from "../scheduleService";
import type { ManualInputGrant } from "../manualInputService";
export type ReportApiGrant = DeliveryGrant & AccountPickerGrant & ScheduleGrant & ManualInputGrant;
/** True when the actor may use the Report Builder in the owner company: the master
 * switch is on and an administrator granted reports.builder.use there. */
export async function reportUseGranted(actorId: string, ownerId: number): Promise<boolean> {
  if (!reportBuilderEnabled() || !actorId) return false;
  return (await loadNamedPermissions(db, actorId, ownerId)).includes(REPORT_BUILDER_USE_PERMISSION);
}
/** The company is the current tenant or one of its explicitly authorized companies. */
function companyInTenantScope(companyId: number): boolean {
  const scope = getDatabaseScopeRuntimeContext();
  if (!scope || scope.kind !== "tenant") return false;
  return (
    companyId === scope.companyId ||
    (scope.scopeMode === "authorized-companies" && scope.authorizedCompanyIds.includes(companyId))
  );
}
/** Full records remain restricted to explicit, unrestricted Developer or Admin memberships.
 * Operator automation approval never substitutes for current source permissions.
 */
export async function checkPilotCompany(actorId: string, companyId: number, ownerId = companyId): Promise<boolean> {
  if (!reportBuilderEnabled() || !actorId || !companyInTenantScope(companyId)) return false;
  const [user] = await db
    .select({ active: users.active, hiddenFields: users.hiddenErpCostFields })
    .from(users)
    .where(eq(users.id, actorId))
    .limit(1);
  const [company] = await db
    .select({ active: companies.active })
    .from(companies)
    .where(eq(companies.id, companyId))
    .limit(1);
  const memberships = await db
    .select({
      role: userCompanyRoles.role,
      assignedLocationId: userCompanyRoles.assignedLocationId,
      cashAccountId: userCompanyRoles.cashAccountId,
      posStation: userCompanyRoles.posStation,
      posViewOnly: userCompanyRoles.posViewOnly,
    })
    .from(userCompanyRoles)
    .where(and(eq(userCompanyRoles.userId, actorId), eq(userCompanyRoles.companyId, companyId)))
    .limit(2);
  const location = await db
    .select({ id: userLocations.id })
    .from(userLocations)
    .where(and(eq(userLocations.userId, actorId), eq(userLocations.companyId, companyId)))
    .limit(1);
  return (
    !!user &&
    !!company &&
    pilotMembershipAllowed({
      active: user.active,
      hiddenFields: user.hiddenFields,
      companyActive: company.active,
      memberships,
      hasLocationRestrictions: !!location.length,
    }) &&
    (await reportUseGranted(actorId, ownerId))
  );
}
function buildReportGrant(actorId: string, ownerId: number, worker = false): ReportApiGrant {
  const owner = async (id: number) => {
    const scope = getDatabaseScopeRuntimeContext();
    return (
      id === ownerId &&
      scope?.kind === "tenant" &&
      scope.companyId === ownerId &&
      (await checkPilotCompany(actorId, ownerId))
    );
  };
  const sourceCompany = async (id: number) => (await owner(ownerId)) && (await checkPilotCompany(actorId, id, ownerId));
  const validatedOutputEnabled = () => process.env.REPORT_BUILDER_VALIDATED_OUTPUT_ENABLED === "true";
  const automation = createAutomationAccess({ actorId, ownerId, owner, sourceCompany });
  const grant: ReportApiGrant = {
    actorId,
    canManage: async (action, id) =>
      (!worker || action === "read") && (action !== "publish" || validatedOutputEnabled()) && (await owner(id)),
    canUseArtifact: async (id) => owner(id),
    canBindSource: async (id, binding) => REPORT_SOURCE_IDS.includes(binding.source) && (await sourceCompany(id)),
    canRead: async (source, id, selection) =>
      REPORT_SOURCE_IDS.includes(source) &&
      selection.source === source &&
      selection.companyIds.includes(id) &&
      (await sourceCompany(id)),
    canBrowseCompany: async (id) => !worker && (await sourceCompany(id)),
    canBrowseKind: async (id, kind) => !worker && REPORT_ACCOUNT_KINDS.includes(kind) && (await sourceCompany(id)),
    canReadAccount: async (account) =>
      REPORT_ACCOUNT_KINDS.includes(account.accountKind) && (await sourceCompany(account.companyId)),
    canManageGroup: async (_action, id) => !worker && (await owner(id)),
    canWriteManualInput: async (id) => !worker && (await owner(id)),
    canGenerate: async (id, templateId, mode) =>
      (await owner(id)) &&
      ((mode === "preview" && !worker) ||
        (mode === "manual" && validatedOutputEnabled()) ||
        (mode === "scheduled" && (await automation.approvedTemplate(templateId)))),
    canReadRun: async (id) => owner(id),
    canDownloadRun: async (id) => owner(id),
    canManageSchedule: async (_action, id) => !worker && (await owner(id)),
    canExecuteSchedule: automation.canExecuteSchedule,
    canManageRecipient: async (action, id) => (!worker || action === "list") && (await owner(id)),
    canConfigureRecipients: async (id) => !worker && (await owner(id)),
    canDeliverReport: automation.canDeliverReport,
    canRetryDelivery: automation.canRetryDelivery,
    validateForPublish: async (input) => {
      if (worker || !validatedOutputEnabled() || !(await owner(input.companyId))) return { ok: false };
      const file = await downloadGeneratedReport({ runId: input.previewRunId }, grant, await reportApiStore());
      return { ok: file.sha256 === input.artifactSha256 };
    },
    validateGenerated: async (input) => ({
      ok:
        input.command.mode === "scheduled"
          ? await automation.validateScheduled(input)
          : input.command.mode === "manual" && !worker && validatedOutputEnabled() && (await owner(ownerId)),
      issues: [],
    }),
  };
  return grant;
}
export async function makeReportApiGrant(actorId: string, ownerId: number): Promise<ReportApiGrant> {
  const request = getCompanyRequestRuntimeContext();
  if (
    !request ||
    request.userId !== actorId ||
    request.companyId !== ownerId ||
    !isReportPilotRole(request.role) ||
    !(await checkPilotCompany(actorId, ownerId))
  ) {
    throw new TemplateError("FORBIDDEN", "Report pilot unavailable");
  }
  return buildReportGrant(actorId, ownerId);
}
/** Only the server worker may construct this grant, inside the exact approved tenant scope. */
export async function makeReportWorkerGrant(actorId: string, ownerId: number): Promise<ReportApiGrant> {
  const scope = getDatabaseScopeRuntimeContext();
  const principal = automationPrincipals(await configuredAutomationPolicy()).find(
    (p) => p.companyId === ownerId && p.principalUserId === actorId
  );
  if (
    getCompanyRequestRuntimeContext() ||
    scope?.kind !== "tenant" ||
    scope.companyId !== ownerId ||
    scope.scopeMode !== "authorized-companies" ||
    !principal
  ) {
    throw new TemplateError("FORBIDDEN", "Approved worker principal unavailable");
  }
  const ids = [scope.companyId, ...scope.authorizedCompanyIds].sort((a, b) => a - b);
  if (JSON.stringify(ids) !== JSON.stringify(principal.sourceCompanyIds))
    throw new TemplateError("FORBIDDEN", "Worker scope changed");
  for (const id of ids)
    if (!(await checkPilotCompany(actorId, id, ownerId)))
      throw new TemplateError("FORBIDDEN", "Worker membership unavailable");
  return buildReportGrant(actorId, ownerId, true);
}
