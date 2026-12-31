import { hasCompanyRule, type CompanyRuleKey, type CompanyRules } from "@shared/companyRules";

/**
 * The special rules of every company, held in memory so that calculations can
 * ask without a query. loadCompanyRules.ts fills it before the server accepts
 * requests. One store per process, also when a module is loaded twice.
 */
type RuleLookup = (companyId: number) => CompanyRules;
const LOOKUP = Symbol.for("erp.company-rule-lookup");
const store = globalThis as typeof globalThis & { [LOOKUP]?: RuleLookup };

export function setCompanyRuleLookup(lookup: RuleLookup): void {
  store[LOOKUP] = lookup;
}

/** Refuses until the rules are loaded: a guess would change posted figures. */
export function companyRules(companyId: number): CompanyRules {
  const lookup = store[LOOKUP];
  if (!lookup) throw new Error("Company rules are not loaded. Call loadCompanyRules() first.");
  return lookup(companyId);
}

export function companyHasRule(companyId: number | null | undefined, key: CompanyRuleKey): boolean {
  return companyId != null && hasCompanyRule({ specialRules: companyRules(companyId) }, key);
}
