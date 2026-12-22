import { and, eq } from "drizzle-orm";
import { userCompanyRoles } from "@shared/schema";
import { CUSTOM_BASE, type CustomUserType, typeOverrides } from "@shared/customUserTypes";
import { applyUserFeatureOverrides } from "@shared/userAccessOverrides";
import { customFinancialFields } from "@shared/customFinancialFields";
import type { CustomAccessSimulation } from "@shared/customAccessSimulation";
import manifest from "../../../config/route-access-manifest.json";
import {
  RouteAccessResolver,
  type EffectiveRouteAccess,
  type RouteAccessManifest,
  type RoleRule,
} from "../../security/access/routeAccessManifest";
import { buildPermissionMap, canAccess } from "../../lib/permissionHelpers";
import { db } from "../../db";
import { storage } from "../../storage";
import { assignedType } from "./customUserTypes";
import { customActionAllowed, customRequestReadAllowed, customRequestWriteGrant } from "./customRequestPolicy";
import { isViewOnlyWriteBlocked } from "./viewOnlyWritePolicy";
import { savedSimulationPages } from "./customSimulationPages";
import type { SimulationInput } from "./customSimulationInput";

const accessManifest = manifest as RouteAccessManifest;
const resolver = new RouteAccessResolver(accessManifest);
const sessionRules = new Map(
  accessManifest.routes.map((route) => [route.id, route.roles === "any" ? undefined : route.roles.session])
);

function refusesNormalUser(rule: RoleRule | undefined) {
  return (rule?.allow && !rule.allow.includes(CUSTOM_BASE)) || rule?.deny?.includes(CUSTOM_BASE);
}

function roleRefused(access: EffectiveRouteAccess) {
  return (
    access.companyRoles.some(refusesNormalUser) || access.ruleIds.some((id) => refusesNormalUser(sessionRules.get(id)))
  );
}
type Decision = Pick<CustomAccessSimulation, "decision" | "reason" | "missingPermissions" | "deletionDays">;
const denied = (reason: string, missingPermissions: string[] = []): Decision => ({
  decision: "denied",
  reason,
  missingPermissions,
});
const pending = (reason: string, deletionDays?: number | null): Decision => ({
  decision: "conditional",
  reason,
  missingPermissions: [],
  ...(deletionDays === undefined ? {} : { deletionDays }),
});

function evaluateCustomStage(entry: CustomUserType, access: EffectiveRouteAccess, input: SimulationInput): Decision {
  if (input.method === "GET" || input.method === "HEAD")
    return customRequestReadAllowed(entry, access, input.profile)
      ? pending("read_policy_passed")
      : denied("custom_read_denied");
  if (
    entry.businessActions === undefined ||
    !isViewOnlyWriteBlocked("View Only", input.method, input.path.toLowerCase())
  )
    return pending("legacy_or_transport");
  const grant = customRequestWriteGrant(entry, access);
  // An empty metadata object is a hypothetical body, not a valid request.
  // The real handler must still check the supplied body and persisted record.
  if (!grant || !customActionAllowed(entry, grant, {})) return denied("custom_write_denied");
  return pending("write_requires_handler", grant.days);
}

function companyMismatch(access: EffectiveRouteAccess, input: SimulationInput, companyId: number) {
  return (
    (input.explicitCompanyId !== undefined && input.explicitCompanyId !== companyId) ||
    (!access.crossCompany.size && access.pathCompanyIds.some((id) => Number(id) !== companyId))
  );
}

function evaluateRequest(
  entry: CustomUserType,
  access: EffectiveRouteAccess | null,
  input: SimulationInput,
  companyId: number,
  permissions: Map<string, boolean>
): Decision {
  if (!access || access.methodFallback) return denied("undeclared_method_or_route");
  if (access.companyScope === "none" || access.companyScope === "context-optional")
    return { decision: "not_evaluated", reason: "outside_company_boundary", missingPermissions: [] };
  if (companyMismatch(access, input, companyId)) return denied("company_mismatch");
  if (roleRefused(access)) return denied("role_denied");
  const missing = access.permissions
    .filter(
      (permission) =>
        !permission.bypassRoles.includes(CUSTOM_BASE) && !canAccess(CUSTOM_BASE, permission.key, permissions)
    )
    .map((permission) => permission.key);
  if (missing.length) return denied("permission_denied", missing);
  return evaluateCustomStage(entry, access, input);
}

/** Reads only the selected company's canonical membership and saved type.
 * Never constructs a fake session, executes middleware, invokes a handler or retrieves a target record. */
export async function simulateCustomEmployeeAccess(
  companyId: number,
  userId: string,
  input: SimulationInput
): Promise<CustomAccessSimulation | null> {
  const [member] = await db
    .select({
      role: userCompanyRoles.role,
      assignedLocationId: userCompanyRoles.assignedLocationId,
      canDeleteRecords: userCompanyRoles.canDeleteRecords,
      daybookEditDays: userCompanyRoles.daybookEditDays,
    })
    .from(userCompanyRoles)
    .where(and(eq(userCompanyRoles.companyId, companyId), eq(userCompanyRoles.userId, userId)))
    .limit(1);
  if (!member) return null;
  const assignment = member.role === CUSTOM_BASE ? await assignedType(db, companyId, userId) : null;
  const access = resolver.resolve(input.method, input.path);
  const base = {
    userId,
    companyId,
    role: member.role,
    typeName: assignment?.entry.name ?? null,
    method: input.method,
    path: input.displayPath,
    ruleIds: access?.ruleIds ?? [],
    pendingPolicies: access?.policies ?? [],
    assignedLocationId: member.assignedLocationId,
    canDeleteRecords: member.canDeleteRecords ?? false,
    daybookEditDays: member.daybookEditDays ?? 0,
  };
  if (!assignment)
    return { ...base, decision: "not_evaluated", reason: "no_saved_custom_type", missingPermissions: [] };
  const [roleRows, pages] = await Promise.all([
    storage.getRoleFeaturePermissions(companyId),
    savedSimulationPages(companyId, userId, assignment.entry),
  ]);
  const permissions = applyUserFeatureOverrides(
    buildPermissionMap(roleRows, member.role),
    member.role,
    typeOverrides(assignment.entry)
  );
  return {
    ...base,
    pages,
    financialFields: customFinancialFields(assignment.entry),
    ...evaluateRequest(assignment.entry, access, input, companyId, permissions),
  };
}
