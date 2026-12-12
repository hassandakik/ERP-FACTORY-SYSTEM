import { useCompany } from "@/contexts/CompanyContext";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";

type PendingInvoiceRow = {
  id: number; invoiceNumber?: string; customerName: string; proformaName?: string | null;
  containerNumber?: string | null; containerNotes?: string | null; orderDate: string;
  totalQtyBales: number; status: string;
};

const columns = defineLoadedTableColumns(
  ["order", "customer", "proforma", "container", "notes", "date", "bales", "status"] as const,
  { order: "Order #", customer: "Customer", proforma: "Proforma", container: "Container", notes: "Notes", date: "Date", bales: "Bales", status: "Status" },
  { order: "text", customer: "text", proforma: "text", container: "text", notes: "text", date: "date", bales: "number", status: "text" },
  {
    order: (r: PendingInvoiceRow) => r.invoiceNumber || "#" + r.id, customer: (r: PendingInvoiceRow) => r.customerName || null,
    proforma: (r: PendingInvoiceRow) => r.proformaName || null, container: (r: PendingInvoiceRow) => r.containerNumber || null,
    notes: (r: PendingInvoiceRow) => r.containerNotes || null, date: (r: PendingInvoiceRow) => r.orderDate?.slice(0,10) || null,
    bales: (r: PendingInvoiceRow) => r.totalQtyBales == null ? null : String(r.totalQtyBales),
    status: (r: PendingInvoiceRow) => ({ PENDING_VERIFICATION: "Pending", VERIFIED: "Verified", FINALIZED: "Finalized" } as Record<string,string>)[r.status] ?? r.status,
  }
);

export function usePendingInvoiceColumnRules<Row extends PendingInvoiceRow>(rows: readonly Row[], statusFilter: string, ready: boolean) {
  const { selectedCompany } = useCompany();
  // define the generic row contract so the caller retains every original DTO field
  const rowColumns = defineLoadedTableColumns<Row, (typeof columns.fields)[number]>(columns.fields, columns.labels, columns.kinds, columns.values);
  return useToolbarColumnRules(ready ? rows : [], rowColumns, JSON.stringify([selectedCompany?.id, selectedCompany?.role, statusFilter, ready]),
    "pending-invoices", "Invoice column filters");
}
