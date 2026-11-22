// Extracted from ./voucher-sidebar.ts
import { isSupplierVisibleToCompany } from "../helpers/supplierBalanceHelpers";
import { loadPartyOpeningSides } from "../helpers/partyOpeningSide";
import type { handleGetAccountsVoucherSidebarStep1 } from "./handleGetAccountsVoucherSidebarStep1";

export async function handleGetAccountsVoucherSidebarStep2({
  ledgersRaw,
  allSuppliers,
  companyId,
  employees,
}: Pick<
  Extract<Awaited<ReturnType<typeof handleGetAccountsVoucherSidebarStep1>>, { done: false }>,
  "ledgersRaw" | "allSuppliers" | "companyId" | "employees"
>) {
  // Strip internal system-only accounts (sp_stock, sp_opnbal are isHidden=true for a reason)
  // This sidebar is also a voucher account chooser; never offer group headings.
  const groupParentIds = new Set(ledgersRaw.filter((a) => a.parentId != null).map((a) => a.parentId));
  const ledgers = ledgersRaw.filter(
    (a) => !["sp_stock", "sp_opnbal", "Group"].includes(a.subType ?? "") && !groupParentIds.has(a.id)
  );

  // getAllSuppliers() is not company-scoped, so foreign tenants' rows have to
  // be dropped here rather than left to the isChildCompany filter below, which
  // a company resolving to itself never applies — and which would otherwise
  // also apply those suppliers' opening balances.
  const suppliers = allSuppliers.filter((supplier) => isSupplierVisibleToCompany(supplier, companyId));
  const [employeeOpeningSides, supplierOpeningSides] = await Promise.all([
    loadPartyOpeningSides(
      "employees",
      employees.map((employee) => employee.id)
    ),
    loadPartyOpeningSides(
      "suppliers",
      suppliers.map((supplier) => supplier.id)
    ),
  ]);
  return { ledgers, suppliers, employeeOpeningSides, supplierOpeningSides };
}
