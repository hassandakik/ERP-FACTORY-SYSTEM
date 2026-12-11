import { storage } from "../../storage";
import { canAuthorizeVerifiedFactoryImport } from "./verifiedFactoryImportRolePolicy";

export async function hasVerifiedFactoryImportAuthorization(userId: string, erpCompanyId: number, factoryCompanyId: number) {
  if (!userId) return false;
  const roles = await storage.getUserCompaniesWithRoles(userId);
  return canAuthorizeVerifiedFactoryImport(roles, erpCompanyId, factoryCompanyId);
}
