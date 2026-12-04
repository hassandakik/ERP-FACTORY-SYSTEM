import { useCompany, type Company } from "@/contexts/CompanyContext";
import { useCan } from "@/hooks/useCan";

const operators = ["Owner", "Admin", "Developer"];
const financialApprovers = ["Owner", "Developer"];

export function canUseSackFactory(company: Company | undefined, financial = false) {
  return (
    !!company &&
    company.active &&
    ["factory", "factory_v2"].includes(company.companyType) &&
    company.assignedLocationId == null &&
    (financial ? financialApprovers : operators).includes(company.role ?? "")
  );
}

export function useSackOperatorAccess(companyId: number) {
  const { selectedCompany, isCheckingCompanySession } = useCompany();
  const unrestricted = !isCheckingCompanySession && isRetailOperator(selectedCompany, companyId);
  const imports = useCan("retail.stock_imports", "import", {
    featureKey: "act_import_data",
    legacyAllowed: unrestricted,
  });
  const cost = useCan("retail.stock_items", "view", { featureKey: "fld_cost_price", legacyAllowed: unrestricted });
  const transfer = useCan("retail.transfers", "create", {
    featureKey: "act_transfer_stock",
    legacyAllowed: unrestricted,
  });
  const accounting = useCan("erp.vouchers", "view", { featureKey: "mod_accounting", legacyAllowed: unrestricted });
  const vouchers = useCan("erp.vouchers", "create", { featureKey: "act_create_voucher", legacyAllowed: unrestricted });
  const intake = imports.allowed && cost.allowed;
  const canBook = accounting.allowed && vouchers.allowed;
  return {
    intake,
    offload: intake && transfer.allowed,
    reconcile: intake && accounting.allowed,
    postReceipt: intake && canBook,
    financialApproval: cost.allowed && canBook && financialApprovers.includes(selectedCompany?.role ?? ""),
  };
}

function isRetailOperator(selectedCompany: Company | null | undefined, companyId: number) {
  return (
    selectedCompany?.id === companyId &&
    selectedCompany.companyType === "retail" &&
    selectedCompany.assignedLocationId == null &&
    operators.includes(selectedCompany.role ?? "")
  );
}
