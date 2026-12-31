/**
 * The companies that a rule or a reviewed correction names one by one.
 *
 * Whether a rule applies is never decided here: ask companyHasRule (server) or
 * hasCompanyRule (shared/companyRules.ts), so a new company that happens to get
 * one of these numbers is an ordinary company. These numbers only say which
 * company's records a reviewed correction or agreement names.
 */
export const COMPANY = {
  /** HADI, the Lubumbashi ERP company. */
  HADI: 1,
  BEIRA: 7,
  KINSHASA: 8,
  MALI: 9,
  JNAH_FACTORY: 12,
  HASSAN_PROPERTIES: 13,
  JNAH: 17,
  /** Zambia, with the Kitwe rentals. */
  ZAMBIA: 19,
} as const;
