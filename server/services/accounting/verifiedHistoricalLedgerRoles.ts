/** Production historical identities verified against ledger masters on 2026-12-21.
 * The company, ID, code and account type must all match; display names are not identity.
 * These are reviewed bindings, not a fuzzy account-name matcher.
 */
export interface HistoricalLedgerBinding {
  companyId: number;
  role: string;
  id: number;
  code: string;
  accountType: string;
}
export const historicalLedgerRoles: readonly HistoricalLedgerBinding[] = [
  {
    "companyId": 1,
    "role": "Rent Expense - ERP Shops",
    "id": 1007,
    "code": "SHOP-RENT-EXP-1780665075822",
    "accountType": "Indirect Expense"
  },
  {
    "companyId": 1,
    "role": "Security Deposits Paid",
    "id": 880,
    "code": "SEC-DEP-PAID-1776937869799",
    "accountType": "Asset"
  },
  {
    "companyId": 8,
    "role": "Salary Expense",
    "id": 485,
    "code": "SALARY_EXPENSE",
    "accountType": "Indirect Expense"
  },
  {
    "companyId": 8,
    "role": "Rent Expense - ERP Shops",
    "id": 877,
    "code": "SHOP-RENT-EXP-1776864764047",
    "accountType": "Indirect Expense"
  },
  {
    "companyId": 8,
    "role": "Security Deposits Paid",
    "id": 879,
    "code": "SEC-DEP-PAID-1776936577629",
    "accountType": "Asset"
  },
  {
    "companyId": 8,
    "role": "Salary Expense - Workers",
    "id": 1324,
    "code": "SAL_EXP_KINSHASA",
    "accountType": "Indirect Expense"
  },
  {
    "companyId": 9,
    "role": "Rent Expense - ERP Shops",
    "id": 4930,
    "code": "SHOP-RENT-EXP-1797574976612",
    "accountType": "Indirect Expense"
  },
  {
    "companyId": 9,
    "role": "Security Deposits Paid",
    "id": 4938,
    "code": "SEC-DEP-PAID-1797580869805",
    "accountType": "Asset"
  },
  {
    "companyId": 12,
    "role": "Factory Worker Advances",
    "id": 796,
    "code": "1",
    "accountType": "Asset"
  },
  {
    "companyId": 12,
    "role": "Factory Worker Payroll",
    "id": 808,
    "code": "2",
    "accountType": "Indirect Expense"
  },
  {
    "companyId": 12,
    "role": "Payroll Payable",
    "id": 811,
    "code": "3",
    "accountType": "Liability"
  },
  {
    "companyId": 12,
    "role": "Factory Workers Salary Payable",
    "id": 896,
    "code": "1001",
    "accountType": "Accounts Payable"
  },
  {
    "companyId": 12,
    "role": "Factory Advance Adjustments",
    "id": 897,
    "code": "1002",
    "accountType": "Equity"
  },
  {
    "companyId": 12,
    "role": "Insurance Expense",
    "id": 1363,
    "code": "1016",
    "accountType": "Indirect Expense"
  },
  {
    "companyId": 12,
    "role": "Salary Expense - Workers",
    "id": 1577,
    "code": "1075",
    "accountType": "Indirect Expense"
  },
  {
    "companyId": 13,
    "role": "Rental Income - Properties",
    "id": 860,
    "code": "RENT-INC-1776558089916",
    "accountType": "Income"
  },
  {
    "companyId": 13,
    "role": "Tenant Deposits",
    "id": 861,
    "code": "TENANT-DEP-1776558450976",
    "accountType": "Liability"
  },
  {
    "companyId": 17,
    "role": "Rent Expense - ERP Shops",
    "id": 2139,
    "code": "SHOP-RENT-EXP-1784027392519",
    "accountType": "Indirect Expense"
  },
  {
    "companyId": 19,
    "role": "Rent Expense - ERP Shops",
    "id": 4592,
    "code": "SHOP-RENT-EXP-1796221169279",
    "accountType": "Indirect Expense"
  },
  {
    "companyId": 12,
    "role": "Bonus Expense - Workers",
    "id": 1578,
    "code": "1076",
    "accountType": "Indirect Expense"
  }
];
export function historicalLedgerRole(companyId: number, role: string) {
  return historicalLedgerRoles.find((binding) => binding.companyId === companyId && binding.role === role);
}

export function assertHistoricalLedgerBinding(
  binding: Pick<HistoricalLedgerBinding, "companyId" | "id" | "code" | "accountType">,
  account: { companyId: number; id: number; code: string; accountType: string; active: boolean; deletedAt: unknown }
) {
  if (account.companyId !== binding.companyId || account.id !== binding.id ||
      account.code !== binding.code || account.accountType !== binding.accountType ||
      !account.active || account.deletedAt != null) {
    throw new Error(`Historical ledger #${binding.id} no longer matches its verified identity; review the account before posting.`);
  }
}
