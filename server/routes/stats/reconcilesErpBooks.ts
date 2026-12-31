import type { Request } from "express";
import type { CompanyRuleKey } from "@shared/companyRules";
import type { Company } from "@shared/schema";
import { companyHasRule } from "../../services/company-rules/companyRuleRegistry";

/** The full ERP report of a company whose books need this rule's reconciliation. */
export function reconcilesErpBooks(req: Request, company: Company | undefined, rule: CompanyRuleKey) {
  if (company?.companyType !== "erp" || req.query.stockAdjustments !== "1") return false;
  return companyHasRule(company.id, rule);
}
