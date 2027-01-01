import { useCompany } from "@/contexts/CompanyContext";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import type { CustomerOrder } from "./types";
import type { InvoiceColumnKey } from "./InvoiceOrderRowParts";
import { getFactoryInvoiceDate, getOverloadedBales, getRemainingBales } from "./invoiceCalculations";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog, factorySalesText } from "@/i18n/catalog/factory-sales";

const numeric = (value: unknown) =>
  value == null || value === "" || !Number.isFinite(Number(value)) ? null : String(Number(value));
const text = (value: string | null | undefined) => value || null;
const optional = [
  "loading",
  "proforma",
  "container",
  "bookingInfo",
  "agent",
  "destination",
  "notes",
  "date",
  "status",
  "bales",
  "weight",
  "remaining",
] as const;
type Field = "customer" | (typeof optional)[number];

/** Rules apply to the full authorized invoice directory, before any displayed grouping. */
export function useInvoiceDirectoryColumnRules(
  orders: readonly CustomerOrder[],
  isColumnVisible: (field: InvoiceColumnKey) => boolean,
  toolbarScope: string,
  ready: boolean
) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const { selectedCompany } = useCompany();
  const fields: Field[] = ["customer", ...optional.filter(isColumnVisible)];
  const columns = defineLoadedTableColumns<CustomerOrder, Field>(
    fields,
    {
      customer: t("factory-sales.customer"),
      loading: t("factory-sales.loading3"),
      proforma: t("factory-sales.proforma"),
      container: t("factory-sales.container2"),
      bookingInfo: t("factory-sales.bookingInfo"),
      agent: t("factory-sales.agent"),
      destination: t("factory-sales.destination2"),
      notes: t("factory-sales.notes"),
      date: t("factory-sales.date"),
      status: t("factory-sales.status"),
      bales: t("factory-sales.bales2"),
      weight: t("factory-sales.weight"),
      remaining: t("factory-sales.remaining2"),
    },
    {
      customer: "text",
      loading: "number",
      proforma: "text",
      container: "text",
      bookingInfo: "text",
      agent: "text",
      destination: "text",
      notes: "text",
      date: "date",
      status: "text",
      bales: "number",
      weight: "number",
      remaining: "text",
    },
    {
      customer: (r) => text(r.customerName),
      loading: (r) => numeric(r.id),
      proforma: (r) => text(r.proformaName),
      container: (r) => text(r.containerNumber),
      bookingInfo: (r) => text(r.bookingInfo),
      agent: (r) => text(r.agentName),
      destination: (r) => text(r.destination),
      notes: (r) => text(r.containerNotes),
      date: (r) => getFactoryInvoiceDate(r),
      status: createColumnsStatus({ t }),
      bales: (r) => numeric(r.totalQtyBales),
      weight: (r) => (Number(r.totalWeightKg) ? numeric(r.totalWeightKg) : null),
      remaining: (r) => {
        if (Number(r.proformaExpectedBales || 0) <= 0) return null;
        const remaining = getRemainingBales(r),
          overloaded = getOverloadedBales(r);
        return remaining > 0 ? String(remaining) : overloaded > 0 ? "+" + overloaded : t("factory-sales.done");
      },
    }
  );
  const scope = JSON.stringify([selectedCompany?.id, selectedCompany?.role, toolbarScope, fields, ready]);
  return useToolbarColumnRules(
    ready ? orders : [],
    columns,
    scope,
    "factory-invoice-directory",
    t("factory-sales.invoiceColumnFilters")
  );
}

function createColumnsStatus({ t }: { t: typeof factorySalesText }) {
  return (r: CustomerOrder) =>
    (
      ({
        DRAFT: t("factory-sales.draft"),
        LOADING: t("factory-sales.loading2"),
        PENDING_VERIFICATION: t("factory-sales.verified"),
        VERIFIED: t("factory-sales.verified"),
        FINALIZED: t("factory-sales.finalized"),
        CANCELLED: t("factory-sales.cancelled2"),
      }) as Record<string, string>
    )[r.status] ?? r.status;
}
