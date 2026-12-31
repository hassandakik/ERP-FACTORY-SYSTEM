import { hasCompanyRule, type CompanyRules } from "./companyRules";

/** GC–LSHI and Kinshasa have their own reconciliations; every other ERP company uses the ordinary comparison. */
export function showsErpPositionComparison(
  company: { companyType?: string | null; specialRules?: CompanyRules | null } | null | undefined
): boolean {
  return (
    company?.companyType === "erp" &&
    !hasCompanyRule(company, "gc_lshi_position") &&
    !hasCompanyRule(company, "kinshasa_profit_basis")
  );
}
