import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { Request } from "express";
import { isErpTesterForbiddenApiPath } from "@shared/erpTestCompanyAccess";
import { type ActiveCompanyPermissionContext } from "../../services/security/activeCompanyPermissionContext";
import { classifyUserLocationConfigurationRoute } from "../../services/security/userLocationConfigurationPolicy";
import type { EffectiveRouteAccess } from "./routeAccessManifest";

export function determineExplicitScope(
  explicitAuthorizedCompanyId: number | null,
  useGlobalAuthorizedCompanyScope: boolean
) {
  const useExplicitAuthorizedCompanyScope = explicitAuthorizedCompanyId !== null;
  const useAuthorizedCompanyScope = useGlobalAuthorizedCompanyScope || useExplicitAuthorizedCompanyScope;
  return useAuthorizedCompanyScope;
}

export function canSelectCompany(context: ActiveCompanyPermissionContext, access: EffectiveRouteAccess, req: Request) {
  return hasRolePermission(context.role, "system.developer") && access.crossCompany.has("developer-user-location")
    ? classifyUserLocationConfigurationRoute(req.path)
    : null;
}

export function allowsOtherCompany(
  otherCompany: boolean,
  context: ActiveCompanyPermissionContext,
  access: EffectiveRouteAccess
) {
  return (
    otherCompany &&
    hasRolePermission(context.role, "system.developer") &&
    access.crossCompany.has("developer-role-administration")
  );
}

export function staleSessionRole(sessionRoleIsStale: boolean, context: ActiveCompanyPermissionContext, req: Request) {
  return (
    sessionRoleIsStale &&
    hasRolePermission(context.role, "restricted.erp_tester") &&
    isErpTesterForbiddenApiPath(req.path)
  );
}
