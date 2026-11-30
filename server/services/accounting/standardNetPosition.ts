import {
  classifyEquityAccounts,
  classifyNetPositionAccounts,
  type AccountBalance,
  type AccountLike,
} from "../../netPositionHelper";
import { isExcludedFromCompany12ManagementReports } from "../../lib/payrollOverpaymentReporting";
import { readRetailNetPositionStock } from "../retail/retailNetPositionStock";
import { ledgerCarriesStock } from "./perpetualInventory/reportBasis";
import type { NetPositionPartyOptions } from "./balances/netPositionParties";

/**
 * Shared read-only balance-sheet preparation for standard ERP company types.
 * Supplier Partner (including Golden Coast), Factory, and unknown types
 * retain their existing report pipelines.
 */
export type StandardNetPositionReport = "live" | "historical" | "excel";

export function usesStandardErpNetPosition(companyType: string | null | undefined): boolean {
  return companyType === "erp" || companyType === "properties" || companyType === "retail";
}

/** Historical snapshots intentionally omit the payroll-current-balance memo. */
export function standardNetPositionPartyOptions(
  toDate: string | null,
  report: StandardNetPositionReport
): NetPositionPartyOptions {
  return {
    asOf: toDate,
    customers: true,
    suppliers: true,
    factorySuppliers: false,
    employees: "erp",
    codes: "erp",
    ...(report === "historical" ? {} : { payrollCurrentBalanceMemo: true }),
    banks: true,
    missingAccounts: false,
  };
}

interface StandardNetPositionInput {
  companyId: number;
  companyType: string | null | undefined;
  toDate: string | null;
  companyAccounts: AccountLike[];
  accountBalances: Map<number, AccountBalance>;
  customerLedgerIds: ReadonlySet<number>;
  report: StandardNetPositionReport;
}

/**
 * Preserve each report's pre-existing account inclusion rules. Excel has an
 * Insurance-liability exclusion; the dashboard and historical snapshot apply
 * the company-12 management predicate before classification. Do not normalize
 * these differences as part of a behavior-preserving refactor.
 */
function selectStandardNetPositionAccounts({
  companyId,
  companyAccounts,
  customerLedgerIds,
  report,
}: Pick<StandardNetPositionInput, "companyId" | "companyAccounts" | "customerLedgerIds" | "report">): AccountLike[] {
  const selected = companyAccounts.filter((a) => {
    if (a.subType === "sp_stock" || a.subType === "sp_cost_clearing") return false;
    return report !== "excel" || !(a.accountType === "Liability" && a.name?.startsWith("Insurance"));
  });
  return selected.filter((a) => {
    if (customerLedgerIds.has(a.id)) return false;
    return report === "excel" || !isExcludedFromCompany12ManagementReports(companyId, a);
  });
}

/**
 * Reuse the existing classifier, stock cut-over, Retail inventory source, and
 * equity classifier in their original order. Report-specific SQL, rental
 * adjustments, OTW, FX, accumulation, rounding and output stay with their
 * existing callers; no posted accounting data is changed.
 */
/** Error code for a company type outside the shared standard Net Position. */
export const STANDARD_NET_POSITION_UNSUPPORTED_COMPANY_TYPE = "STANDARD_NET_POSITION_UNSUPPORTED_COMPANY_TYPE" as const;

export async function classifyStandardErpNetPosition(input: StandardNetPositionInput) {
  const { companyId, companyType, toDate, companyAccounts, accountBalances } = input;
  if (!usesStandardErpNetPosition(companyType)) {
    throw new Error(STANDARD_NET_POSITION_UNSUPPORTED_COMPANY_TYPE);
  }
  const accountsForClassify = selectStandardNetPositionAccounts(input);
  const ledgerStock = await ledgerCarriesStock(companyId, toDate);
  const retailStock = await readRetailNetPositionStock(
    companyId,
    companyType,
    toDate,
    accountsForClassify,
    accountBalances
  );
  const classified = classifyNetPositionAccounts(
    retailStock ? accountsForClassify.filter((a) => !retailStock.accountIds.has(a.id)) : accountsForClassify,
    accountBalances,
    { includeSupplierTypeAccounts: true, ledgerStockAccounts: ledgerStock }
  );
  const equity = classifyEquityAccounts(companyAccounts, accountBalances);
  return { classified, equity, ledgerStock, retailStock };
}
