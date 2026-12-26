import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import type { SupplierLedgerRow, SupplierWithStats } from "./supplierDisplay";
import { suppliersText } from "@/i18n/catalog/suppliers";

const text = (value: string | null | undefined) => (value && value.trim() ? value.trim() : null);

/*
 * /api/suppliers/stats returns every supplier of the active company with its
 * container count, with no row limit. Supplier, Status and Containers rules run
 * after the search and hide-zero-balance controls. Balance is not a facet: it
 * is a posted value that can be hidden by role and summed across currencies.
 */
export const supplierDirectoryColumns = defineLoadedTableColumns(
  ["supplier", "status", "containers"] as const,
  {
    get supplier() {
      return suppliersText("suppliers.supplier");
    },
    get status() {
      return suppliersText("suppliers.status");
    },
    get containers() {
      return suppliersText("suppliers.containers2");
    },
  },
  { supplier: "text", status: "text", containers: "number" },
  {
    supplier: (row: SupplierWithStats) => text(row.legalName),
    status: (row: SupplierWithStats) =>
      row.active ? suppliersText("suppliers.active") : suppliersText("suppliers.inactive"),
    containers: (row: SupplierWithStats) => String(Number(row.containerCount || 0)),
  }
);

/*
 * /api/suppliers/:id/unified-ledger returns every line for the authorized
 * companies (and period), with no row limit. Date, Company, Destination, Type
 * and Ref rules run after the company, destination, date and hide-payments
 * controls. Each row's Balance (or destination Net) is computed before any rule
 * and never changes; Debit, Credit and Balance are not facets.
 */
export const supplierLedgerColumns = defineLoadedTableColumns(
  ["date", "company", "destination", "type", "ref"] as const,
  {
    get date() {
      return suppliersText("suppliers.date");
    },
    get company() {
      return suppliersText("suppliers.company");
    },
    get destination() {
      return suppliersText("suppliers.destination");
    },
    get type() {
      return suppliersText("suppliers.type");
    },
    get ref() {
      return suppliersText("suppliers.ref");
    },
  },
  { date: "date", company: "text", destination: "text", type: "text", ref: "text" },
  {
    date: (row: SupplierLedgerRow) => text(row.date?.slice(0, 10)),
    company: (row: SupplierLedgerRow) => text(row.companyName),
    destination: (row: SupplierLedgerRow) => text(row.destinationCompanyName) ?? suppliersText("suppliers.unassigned"),
    type: (row: SupplierLedgerRow) =>
      row.voucherType === "Payment" || row.debit > 0 ? suppliersText("suppliers.payment") : text(row.voucherType),
    ref: (row: SupplierLedgerRow) => text(row.containerNumber) ?? text(row.docNumber),
  }
);
