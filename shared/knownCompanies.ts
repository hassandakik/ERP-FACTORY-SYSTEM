/**
 * The companies that a rule or a reviewed correction names one by one.
 *
 * A rule for every company does not belong here: give it a setting. These are
 * agreements of one company (a rental contract, an opening balance), so the
 * code says which company it means instead of a bare number.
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
