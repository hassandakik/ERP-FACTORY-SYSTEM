import type { NetPositionPartyOptions } from "./balances/netPositionPartiesHelpers";
import type { ErpNetPositionReport } from "./erpNetPositionAccountPolicy";

/** Supplier liabilities belong to the company whose vouchers posted them. */
export const ERP_NET_POSITION_INCLUDES_SUPPLIERS = true;

/** Canonical generic ERP party-balance options; preserve the historical memo profile. */
export function erpNetPositionPartyOptions(
  report: ErpNetPositionReport,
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
