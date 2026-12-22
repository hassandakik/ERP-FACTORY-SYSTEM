import { isExcludedFromCompany12ManagementReports } from "../../lib/payrollOverpaymentReporting";
import type { AccountLike, ClassifyOptions } from "../../netPositionHelper";
import type { NetPositionPartyOptions } from "./balances/netPositionPartiesHelpers";

/**
 * The one ERP net-position rule set (audit 3.8).
 *
 * Every generic ERP net-position report — the live dashboard
 * (/api/stats/net-profit), the dated snapshot (calculateNetPositionAsOf, which
 * also feeds the monthly, group and all-companies workbooks) and the Excel
 * export — decides here, and only here:
 *   - which ledger accounts count toward net position (accountDecision),
 *   - which parties the balance engine adds (partyOptions),
 *   - how the classifier treats supplier-type and stock accounts
 *     (classifyOptionsFor).
 * Balances themselves come from the balance engine
 * (balances/ledgerBalanceEngine.ts via netPositionLedgerBalances.ts); the
 * final asset/liability split is netPositionHelper.ts.
 *
 * The three profiles keep their documented, owner-visible differences
 * (docs/engineering/shared-business-engines-integrity.md, "Reconciliation
 * gates"); they are written out once below instead of in one copy per report:
 *
 *   | profile    | supplier-partner accounts                 | extra exclusion                    |
 *   | live       | Cash, Loan, Loans, sp_payable             | company-12 management exclusion    |
 *   | historical | live + sp_hadi_intercompany               | company-12 management exclusion    |
 *   | excel      | live                                      | non-SP "Insurance…" liabilities    |
 *
 * All profiles leave out customer-owned ledger accounts (the engine counts
 * them under the customer) and, for non-SP companies, sp_stock /
 * sp_cost_clearing (the inventory valuation is authoritative). Factory and the
 * Golden Coast projections are separate domains and do not use this module.
 */
export type NetPositionProfile = "live" | "historical" | "excel";
/** @deprecated alias kept for existing callers; use NetPositionProfile. */
export type ErpNetPositionReport = NetPositionProfile;

type PolicyAccount = Pick<AccountLike, "id" | "name" | "classificationName" | "accountType" | "subType">;

export interface ErpNetPositionPolicyContext {
  report: NetPositionProfile;
  companyId: number;
  isSupplierPartner: boolean;
  customerLedgerIds: ReadonlySet<number>;
}

export type ErpNetPositionAccountDecision =
  | "included"
  | "supplier_partner_account_excluded"
  | "supplier_partner_internal_stock"
  | "excel_insurance_liability"
  | "customer_ledger_counted_by_party_engine"
  | "management_payroll_overpayment";

/** Supplier liabilities belong to the company whose vouchers posted them (wave 13, owner decision 2). */
export const ERP_NET_POSITION_INCLUDES_SUPPLIERS = true;

const supplierPartnerTypes = new Set(["Cash", "Loan", "Loans"]);
const internalStockSubtypes = new Set(["sp_stock", "sp_cost_clearing"]);

export function isSupplierPartnerCompany(companyType: string | null | undefined): boolean {
  return companyType === "supplier_partner";
}

function supplierPartnerAccountAllowed(account: PolicyAccount, report: NetPositionProfile): boolean {
  return (
    supplierPartnerTypes.has(account.accountType ?? "") ||
    account.subType === "sp_payable" ||
    (report === "historical" && account.subType === "sp_hadi_intercompany")
  );
}

function ordinaryAccountDecision(account: PolicyAccount, report: NetPositionProfile): ErpNetPositionAccountDecision {
  if (internalStockSubtypes.has(account.subType ?? "")) return "supplier_partner_internal_stock";
  if (report === "excel" && account.accountType === "Liability" && (account.classificationName ?? account.name)?.startsWith("Insurance")) {
    return "excel_insurance_liability";
  }
  return "included";
}

function accountTypeDecision(
  account: PolicyAccount,
  context: ErpNetPositionPolicyContext
): ErpNetPositionAccountDecision {
  if (!context.isSupplierPartner) return ordinaryAccountDecision(account, context.report);
  return supplierPartnerAccountAllowed(account, context.report) ? "included" : "supplier_partner_account_excluded";
}

/** Whether, and why not, one ledger account counts toward net position. */
export function erpNetPositionAccountDecision(
  account: PolicyAccount,
  context: ErpNetPositionPolicyContext
): ErpNetPositionAccountDecision {
  const decision = accountTypeDecision(account, context);
  if (decision !== "included") return decision;
  if (context.customerLedgerIds.has(account.id)) return "customer_ledger_counted_by_party_engine";
  if (context.report !== "excel" && isExcludedFromCompany12ManagementReports(context.companyId, account)) {
    return "management_payroll_overpayment";
  }
  return "included";
}

export function selectErpNetPositionAccounts<T extends PolicyAccount>(
  accounts: readonly T[],
  context: ErpNetPositionPolicyContext
): T[] {
  return accounts.filter((account) => erpNetPositionAccountDecision(account, context) === "included");
}

/**
 * The parties the balance engine adds to a profile. Supplier-partner companies
 * exclude customers by design; the dated snapshot omits the
 * payroll-current-balance memo.
 */
export function erpNetPositionPartyOptions(
  report: NetPositionProfile,
  asOf: string | null,
  isSupplierPartner: boolean
): NetPositionPartyOptions {
  return {
    asOf,
    customers: !isSupplierPartner,
    suppliers: ERP_NET_POSITION_INCLUDES_SUPPLIERS,
    factorySuppliers: false,
    employees: "erp",
    codes: "erp",
    ...(report === "historical" ? {} : { payrollCurrentBalanceMemo: true }),
    banks: true,
    missingAccounts: false,
  };
}

/** Classifier options: SP companies never carry ledger stock; supplier-type accounts always count. */
export function classifyOptionsFor(isSupplierPartner: boolean, ledgerCarriesStock: boolean): ClassifyOptions {
  return {
    includeSupplierTypeAccounts: ERP_NET_POSITION_INCLUDES_SUPPLIERS,
    ledgerStockAccounts: !isSupplierPartner && ledgerCarriesStock,
  };
}
