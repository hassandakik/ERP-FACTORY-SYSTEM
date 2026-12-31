import type { CompanyRules } from "../../shared/companyRules";
import { setCompanyRuleLookup } from "../../server/services/company-rules/companyRuleRegistry";

/** The rules migration 0135 gives the live companies; tests of those rules use the same company numbers. */
export const LIVE_COMPANY_RULES: Readonly<Record<number, CompanyRules>> = {
  1: { gc_lshi_position: true, linked_shop_rent: true },
  7: { beira_stock_history: true },
  8: { kinshasa_profit_basis: true, hidden_correction_voucher: true, eurogulf_stock_codes: true },
  9: { mali_booked_rent: true },
  12: { factory_payroll_history: true },
  13: { properties_rent_history: true },
  17: { jnah_supplier_history: true, jnah_goods_credit: true, debit_note_items: true },
  19: { zambia_profit_bridge: true, kitwe_calendar_rent: true },
};

/** Golden Coast and the waste codes depend on the company's type, so test companies of any number have them. */
export function useLiveCompanyRules(): void {
  setCompanyRuleLookup((id) => ({ golden_coast: true, hmd16_waste_codes: true, ...LIVE_COMPANY_RULES[id] }));
}

/** A new installation: no company has a special rule. */
export function useNoCompanyRules(): void {
  setCompanyRuleLookup(() => ({}));
}
