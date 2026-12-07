import type { CompanyRoleIdentity } from "../../services/security/activeCompanyPermissionPolicy";
import { chooseActiveCompanyRole } from "../../services/security/activeCompanyPermissionPolicy";
import { isPrivilegedRole } from "../../lib/privilegedRoles";

/**
 * A verified export contains Factory financial evidence. Ordinary membership
 * alone must not confer authority to read it or create a local payable.
 * Follow the same live role precedence as the Factory permission boundary.
 */
export function canAuthorizeVerifiedFactoryImport(
  roles: readonly CompanyRoleIdentity[],
  erpCompanyId: number,
  factoryCompanyId: number
): boolean {
  if (!Number.isSafeInteger(erpCompanyId) || erpCompanyId <= 0 ||
      !Number.isSafeInteger(factoryCompanyId) || factoryCompanyId <= 0 ||
      erpCompanyId === factoryCompanyId) return false;
  return isPrivilegedRole(chooseActiveCompanyRole(erpCompanyId, roles)?.role) &&
    isPrivilegedRole(chooseActiveCompanyRole(factoryCompanyId, roles)?.role);
}
