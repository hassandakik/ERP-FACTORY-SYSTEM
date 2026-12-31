import { hasCompanyRule } from "@shared/companyRules";
import { COMPANY } from "@shared/knownCompanies";
import type { Company } from "@/contexts/CompanyContext";

/**
 * Read-only historical reporting assignment, verified via the primary Render
 * production database public.companies table on 2026-11-09:
 * id=13, code=HP, company_type=properties, name=HASSAN PROPERTIES.
 *
 * Match stable identity fields; the company display name is deliberately not
 * used. Both ID and code must match so an unrelated company with a reused ID
 * in another environment cannot silently receive this special view.
 *
 * This does NOT authorize any requests or financial writes. Server company
 * scope, ledger access and all voucher posting rules remain authoritative.
 */
export const HASSAN_PROPERTIES_REPORTING_COMPANY_ID = COMPANY.HASSAN_PROPERTIES;
export const HASSAN_PROPERTIES_REPORTING_COMPANY_CODE = "HP";

export function hasHassanPropertiesHistoricalReportingPolicy(
  company: Pick<Company, "id" | "code" | "companyType" | "specialRules"> | null | undefined
): boolean {
  return (
    company?.companyType === "properties" &&
    company.id === HASSAN_PROPERTIES_REPORTING_COMPANY_ID &&
    company.code === HASSAN_PROPERTIES_REPORTING_COMPANY_CODE &&
    hasCompanyRule(company, "properties_rent_history")
  );
}

/** The historical reporting policy tracks these verified production ledger
 * identities, not their editable account names. All rows are already scoped to
 * the selected company by /api/accounts/all-ledger. Never use a name fallback
 * that could silently pick a replacement account. */
export function resolveHistoricalRentalLedgerAccounts<T extends { id: number; code: string }>(
  companyId: number | undefined,
  accounts: readonly T[]
) {
  const unique = (matches: T[]) => (matches.length === 1 ? matches[0] : undefined);
  if (companyId !== HASSAN_PROPERTIES_REPORTING_COMPANY_ID) {
    return { withdrawal: undefined, deposits: undefined, ali: undefined, cashbox: undefined, cashboxAmbiguous: false };
  }
  const cashboxes = accounts.filter((account) => account.code.trim().toUpperCase() === "PROP-RENT-CASH");
  return {
    // Current names: RENT CASH (ALREADY TAKEN), Guarantees for Renters,
    // and ALI KOLWEZI RENT CASH. Future renames must not hide these balances.
    withdrawal: unique(accounts.filter((account) => account.id === 969)),
    deposits: unique(accounts.filter((account) => account.id === 861)),
    ali: unique(accounts.filter((account) => account.id === 4134)),
    cashbox: unique(cashboxes),
    cashboxAmbiguous: cashboxes.length > 1,
  };
}
