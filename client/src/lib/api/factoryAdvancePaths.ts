/** Lists of advances to factory workers, beyond the entries in `API.factory` (one place, so keys match URLs). */
export const FACTORY_ADVANCE_PATHS = {
  list: "/api/factory/advances",
  cashAccounts: "/api/factory/cash-accounts",
  receivingCashAccounts: "/api/factory/cash-accounts?advanceReceipt=true",
  unvouchered: "/api/factory/advances/unvouchered",
} as const;
