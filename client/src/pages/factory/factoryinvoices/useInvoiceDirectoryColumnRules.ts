import { useCompany } from "@/contexts/CompanyContext";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import type { CustomerOrder } from "./types";
import type { InvoiceColumnKey } from "./InvoiceOrderRow";
import { getFactoryInvoiceDate, getOverloadedBales, getRemainingBales } from "./invoiceCalculations";

const numeric = (value: unknown) => value == null || value === "" || !Number.isFinite(Number(value)) ? null : String(Number(value));
const text = (value: string | null | undefined) => value || null;
const optional = ["loading", "proforma", "container", "bookingInfo", "agent", "destination", "notes", "date", "status", "bales", "weight", "remaining"] as const;
type Field = "customer" | (typeof optional)[number];

/** Rules apply to the full authorized invoice directory, before any displayed grouping. */
export function useInvoiceDirectoryColumnRules(
  orders: readonly CustomerOrder[],
  isColumnVisible: (field: InvoiceColumnKey) => boolean,
  toolbarScope: string,
  ready: boolean
) {
  const { selectedCompany } = useCompany();
  const fields: Field[] = ["customer", ...optional.filter(isColumnVisible)];
  const columns = defineLoadedTableColumns<CustomerOrder, Field>(
    fields,
    {
      customer: "Customer", loading: "Loading #", proforma: "Proforma", container: "Container",
      bookingInfo: "Booking Info", agent: "Agent", destination: "Destination", notes: "Notes",
      date: "Date", status: "Status", bales: "Bales", weight: "Weight", remaining: "Remaining",
    },
    {
      customer: "text", loading: "number", proforma: "text", container: "text", bookingInfo: "text",
      agent: "text", destination: "text", notes: "text", date: "date", status: "text",
      bales: "number", weight: "number", remaining: "text",
    },
    {
      customer: (r) => text(r.customerName), loading: (r) => numeric(r.id), proforma: (r) => text(r.proformaName),
      container: (r) => text(r.containerNumber), bookingInfo: (r) => text(r.bookingInfo), agent: (r) => text(r.agentName),
      destination: (r) => text(r.destination), notes: (r) => text(r.containerNotes),
      date: (r) => getFactoryInvoiceDate(r),
      status: (r) => ({ DRAFT: "Draft", LOADING: "Loading", PENDING_VERIFICATION: "Verified", VERIFIED: "Verified", FINALIZED: "Finalized", CANCELLED: "Cancelled" } as Record<string, string>)[r.status] ?? r.status,
      bales: (r) => numeric(r.totalQtyBales), weight: (r) => Number(r.totalWeightKg) ? numeric(r.totalWeightKg) : null,
      remaining: (r) => {
        if (Number(r.proformaExpectedBales || 0) <= 0) return null;
        const remaining = getRemainingBales(r), overloaded = getOverloadedBales(r);
        return remaining > 0 ? String(remaining) : overloaded > 0 ? "+" + overloaded : "Done";
      },
    }
  );
  const scope = JSON.stringify([selectedCompany?.id, selectedCompany?.role, toolbarScope, fields, ready]);
  return useToolbarColumnRules(ready ? orders : [], columns, scope, "factory-invoice-directory", "Invoice column filters");
}
