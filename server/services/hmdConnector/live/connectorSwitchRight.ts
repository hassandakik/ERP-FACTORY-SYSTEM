import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { storage } from "../../../storage";

/**
 * The switch covers every company. Any administrator may stop it; starting it
 * again takes a Developer or an administrator of every active company.
 */
export async function mayOpenEveryCompany(userId: string): Promise<boolean> {
  const [companies, memberships] = await Promise.all([
    storage.getAllCompanies(),
    storage.getUserCompaniesWithRoles(userId),
  ]);
  const unrestricted = memberships.filter((entry) => entry.assignedLocationId === null);
  if (unrestricted.some((entry) => hasRolePermission(entry.role, "system.developer"))) return true;
  const governed = new Set(
    unrestricted.filter((entry) => hasRolePermission(entry.role, "system.admin")).map((entry) => entry.companyId)
  );
  return companies.filter((company) => company.active).every((company) => governed.has(company.id));
}
