/**
 * Special rules of single companies, stored on the company itself
 * (companies.special_rules) and switched in Settings > Companies.
 *
 * A rule that is absent does not apply, so a new company always gets the
 * ordinary behaviour whatever its number is. The server reads them with
 * companyHasRule in server/services/company-rules/companyRuleRegistry.ts.
 */
export const COMPANY_RULE_KEYS = [
  "gc_lshi_position",
  "linked_shop_rent",
  "beira_stock_history",
  "kinshasa_profit_basis",
  "hidden_correction_voucher",
  "eurogulf_stock_codes",
  "mali_booked_rent",
  "factory_payroll_history",
  "properties_rent_history",
  "jnah_supplier_history",
  "jnah_goods_credit",
  "debit_note_items",
  "zambia_profit_bridge",
  "kitwe_calendar_rent",
  "hmd16_waste_codes",
  "golden_coast",
] as const;

export type CompanyRuleKey = (typeof COMPANY_RULE_KEYS)[number];
export type CompanyRules = Partial<Record<CompanyRuleKey, boolean>>;

const ANY_COMPANY_RULES: Partial<Record<CompanyRuleKey, readonly string[]>> = {
  golden_coast: ["supplier_partner"],
  debit_note_items: ["erp"],
  hmd16_waste_codes: ["factory", "factory_v2"],
};

/** Whether a rule is on for a company loaded with its special rules. */
export function hasCompanyRule(
  company: { specialRules?: CompanyRules | null } | null | undefined,
  key: CompanyRuleKey
): boolean {
  return company?.specialRules?.[key] === true;
}

/**
 * The rules that can be switched for a company: those it already carries, and
 * the few that work for any company of its type. The others rest on accounts
 * and vouchers of the one company they were written for.
 */
export function switchableCompanyRules(company: {
  companyType: string;
  specialRules?: CompanyRules | null;
}): CompanyRuleKey[] {
  return COMPANY_RULE_KEYS.filter(
    (key) => company.specialRules?.[key] !== undefined || ANY_COMPANY_RULES[key]?.includes(company.companyType)
  );
}
