import { isExcludedFromCompany12ManagementReports } from "../../lib/payrollOverpaymentReporting";
import type { AccountLike } from "../../netPositionHelper";

/**
 * Shared pre-classification policy for generic ERP management reports.
 * Keep the existing report-specific differences explicit until a reviewed
 * reconciliation can establish one financial basis. Factory and Golden Coast
 * specialized projections remain outside this policy.
 */
export type ErpNetPositionReport = "live" | "historical" | "excel";

type PolicyAccount = Pick<AccountLike, "id" | "name" | "accountType" | "subType">;

export interface ErpNetPositionPolicyContext {
  report: ErpNetPositionReport;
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

const supplierPartnerTypes = new Set(["Cash", "Loan", "Loans"]);
const internalStockSubtypes = new Set(["sp_stock", "sp_cost_clearing"]);

function supplierPartnerAccountAllowed(account: PolicyAccount, report: ErpNetPositionReport): boolean {
  return (
    supplierPartnerTypes.has(account.accountType ?? "") ||
    account.subType === "sp_payable" ||
    (report === "historical" && account.subType === "sp_hadi_intercompany")
  );
}

function ordinaryAccountDecision(account: PolicyAccount, report: ErpNetPositionReport): ErpNetPositionAccountDecision {
  if (internalStockSubtypes.has(account.subType ?? "")) return "supplier_partner_internal_stock";
  if (report === "excel" && account.accountType === "Liability" && account.name?.startsWith("Insurance")) {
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
