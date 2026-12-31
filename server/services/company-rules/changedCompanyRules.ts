import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { switchableCompanyRules, type CompanyRuleKey, type CompanyRules } from "@shared/companyRules";
import { db } from "../../db";
import { HttpError } from "../../lib/httpError";
import { storage } from "../../storage";
import { hasGoldenCoastAccounts } from "../sp/goldenCoastCompany";

/**
 * The company's rules after the requested switches, or a refusal. They change
 * reported figures, so only an Owner or Developer may switch them, and only
 * rules that can work for this company.
 */
export async function changedCompanyRules(
  companyId: number,
  changes: CompanyRules,
  role: string | null | undefined
): Promise<CompanyRules> {
  if (!hasRolePermission(role, "company.owner_or_developer")) {
    throw new HttpError(403, "Only an Owner or Developer can change a company's special rules.");
  }
  const company = await storage.getCompanyById(companyId);
  if (!company) throw new HttpError(404, "Company not found");
  const allowed = switchableCompanyRules(company);
  const refused = (Object.keys(changes) as CompanyRuleKey[]).filter((key) => !allowed.includes(key));
  if (refused.length > 0) {
    throw new HttpError(400, `These rules do not apply to this company: ${refused.join(", ")}`);
  }
  if (changes.golden_coast === false && (await hasGoldenCoastAccounts(db, companyId))) {
    throw new HttpError(409, "This company already posts through Golden Coast accounts, so the module must stay on.");
  }
  return { ...company.specialRules, ...changes };
}
