import { labelSet } from "@/i18n/labelSet";
import { formatTrackingDay } from "@/lib/format/dates";
import { scopedHistoryViewState } from "@/hooks/use-history-view-state";
import { searchAny } from "@shared/searchNormalization";
import { useQuery } from "@tanstack/react-query";
import { Skeleton } from "@/components/ui/skeleton";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { ExternalLink, Ship } from "lucide-react";
import { SearchField } from "@/components/ui/search-field";
import { EmptyState, ErrorState } from "@/components/ui/page-state";
import { ViewUsd } from "@/components/ViewUsd";
import { useUsdReportProjection } from "@/hooks/use-usd-report-projection";
import { RowsExportMenu, type RowsExportColumn } from "@/components/export/RowsExportMenu";
import { useCompany } from "@/contexts/CompanyContext";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog, factoryProductionText } from "@/i18n/catalog/factory-production";
import { sumRows } from "@/lib/sumRows";

const useView = scopedHistoryViewState("factory-container-tracking");

interface InvoiceContainerRow {
  id: number;
  invoiceNumber: string | null;
  containerNumber: string | null;
  status: string;
  grandTotal: string | null;
  orderDate: string;
  customerName: string | null;
  eta: string | null;
  trackingLink: string | null;
  containerStatus: string | null;
}

const LIST_KEY = "/api/factory/invoice-container-tracking";

const INVOICE_STATUS_LABELS: Record<string, string> = labelSet(
  {
    VERIFIED: "factory-production.verified",
    FINALIZED: "factory-production.finalized",
  },
  factoryProductionText
);

function InvoiceStatus({ status }: { status: string }) {
  const colors: Record<string, string> = {
    VERIFIED: "bg-violet-100 text-violet-800 dark:bg-violet-900/30 dark:text-violet-300",
    FINALIZED: "bg-success-soft text-success-soft-foreground",
  };
  const cls = colors[status] ?? "bg-muted text-muted-foreground";
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-sm text-xs font-medium ${cls}`}>
      {INVOICE_STATUS_LABELS[status] ?? status}
    </span>
  );
}

const TRACKING_COLUMNS: DataTableColumn<InvoiceContainerRow>[] = [
  {
    id: "index",
    header: "#",
    align: "center",
    phone: "hidden",
    headerClassName: "w-10",
    className: "text-muted-foreground text-sm",
    cell: (_row, idx) => idx + 1,
  },
  {
    id: "container",
    get header() {
      return factoryProductionText("factory-production.container");
    },
    phone: "title",
    className: "font-mono font-medium text-sm whitespace-nowrap",
    cellProps: (row) => ({ "data-testid": `text-container-num-${row.id}` }),
    cell: (row) => row.containerNumber,
  },
  {
    id: "customer",
    get header() {
      return factoryProductionText("factory-production.customer");
    },
    className: "whitespace-nowrap text-sm",
    cellProps: (row) => ({ "data-testid": `text-customer-${row.id}` }),
    cell: (row) => row.customerName ?? <span className="text-muted-foreground">—</span>,
  },
  {
    id: "invoice",
    get header() {
      return factoryProductionText("factory-production.invoice2");
    },
    className: "whitespace-nowrap text-sm text-muted-foreground",
    cellProps: (row) => ({ "data-testid": `text-invoice-${row.id}` }),
    cell: (row) => row.invoiceNumber ?? "—",
  },
  {
    id: "cost",
    get header() {
      return factoryProductionText("factory-production.cost");
    },
    numeric: true,
    className: "text-sm",
    cellProps: (row) => ({ "data-testid": `text-cost-${row.id}` }),
    cell: (row) =>
      row.grandTotal ? (
        <ViewUsd value={row.grandTotal} precision={[0, 2]} />
      ) : (
        <span className="text-muted-foreground">—</span>
      ),
    total: (rows) => <ViewUsd value={sumRows(rows, (row) => row.grandTotal)} precision={[0, 2]} />,
  },
  {
    id: "eta",
    header: "ETA",
    className: "whitespace-nowrap text-sm font-medium",
    cellProps: (row) => ({ "data-testid": `text-eta-${row.id}` }),
    cell: (row) =>
      row.eta ? (
        <span className="text-foreground">{formatTrackingDay(row.eta)}</span>
      ) : (
        <span className="text-muted-foreground">—</span>
      ),
  },
  {
    id: "status",
    get header() {
      return factoryProductionText("factory-production.invoiceStatus");
    },
    cellProps: (row) => ({ "data-testid": `text-invoice-status-${row.id}` }),
    cell: (row) => <InvoiceStatus status={row.status} />,
  },
  {
    id: "tracking",
    get header() {
      return factoryProductionText("factory-production.manualTrackingLink");
    },
    cellProps: (row) => ({ "data-testid": `cell-tracking-${row.id}` }),
    cell: (row) =>
      row.trackingLink ? (
        <a
          href={row.trackingLink.startsWith("http") ? row.trackingLink : `https://${row.trackingLink}`}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-1 text-xs text-primary hover:underline"
          data-testid={`link-tracking-open-${row.id}`}
        >
          <ExternalLink className="h-3.5 w-3.5 shrink-0" />
          <span className="max-w-[160px] truncate">{row.trackingLink}</span>
        </a>
      ) : (
        <span className="text-muted-foreground text-xs">—</span>
      ),
  },
];

/** Cost is shown in the viewing currency; the stored USD amount is unchanged. */
function trackingColumns(currencyCode: string): DataTableColumn<InvoiceContainerRow>[] {
  return TRACKING_COLUMNS.map((column) =>
    column.id === "cost"
      ? { ...column, header: factoryProductionText("factory-production.cost4", { currencyCode: String(currencyCode) }) }
      : column
  );
}

function exportColumns(
  rows: InvoiceContainerRow[],
  projection: ReturnType<typeof useUsdReportProjection>
): RowsExportColumn<InvoiceContainerRow>[] {
  return [
    { header: "#", value: (row) => rows.indexOf(row) + 1, type: "number" },
    { header: factoryProductionText("factory-production.container"), value: (row) => row.containerNumber },
    { header: factoryProductionText("factory-production.customer"), value: (row) => row.customerName },
    { header: factoryProductionText("factory-production.invoice2"), value: (row) => row.invoiceNumber },
    {
      header: factoryProductionText("factory-production.cost4", { currencyCode: String(projection.currencyCode) }),
      value: (row) => projection.amount(row.grandTotal),
      type: "money",
      numberFormatOptions: { currencyCode: projection.currencyCode },
    },
    { header: "ETA", value: (row) => (row.eta ? formatTrackingDay(row.eta) : null) },
    {
      header: factoryProductionText("factory-production.invoiceStatus"),
      value: (row) => INVOICE_STATUS_LABELS[row.status] ?? row.status,
    },
    { header: factoryProductionText("factory-production.manualTrackingLink"), value: (row) => row.trackingLink },
  ];
}

/**
 * Container Tracking rules over the complete company list of verified and
 * finalized invoices with a container. Cost is an amount and is never a filter
 * option; the count, table and export follow the visible rows.
 */
export const containerTrackingColumns = defineLoadedTableColumns(
  ["container", "customer", "invoice", "eta", "status"] as const,
  labelSet(
    {
      container: "factory-production.container",
      customer: "factory-production.customer",
      invoice: "factory-production.invoice2",
      eta: "factory-production.eta",
      status: "factory-production.invoiceStatus",
    },
    factoryProductionText
  ),
  { container: "text", customer: "text", invoice: "text", eta: "date", status: "text" },
  {
    container: (r: InvoiceContainerRow) => r.containerNumber || null,
    customer: (r: InvoiceContainerRow) => r.customerName || null,
    invoice: (r: InvoiceContainerRow) => r.invoiceNumber || null,
    eta: (r: InvoiceContainerRow) => (r.eta ? r.eta.slice(0, 10) : null),
    status: (r: InvoiceContainerRow) => INVOICE_STATUS_LABELS[r.status] ?? r.status,
  }
);

export default function FactoryContainerTracking() {
  const { t, tNode } = useModuleTranslation(factoryProductionCatalog);
  const projection = useUsdReportProjection();
  const [search, setSearch] = useView("search", "");
  const { selectedCompany } = useCompany();

  const {
    data: allRowsData,
    isLoading,
    isError,
    refetch,
  } = useQuery<InvoiceContainerRow[]>({
    queryKey: [LIST_KEY],
  });
  const allRows = allRowsData ?? [];

  const filtered = search.trim()
    ? allRows.filter((r) => {
        return searchAny(search, r.containerNumber, r.customerName, r.invoiceNumber);
      })
    : allRows;
  const rules = useToolbarColumnRules(
    filtered,
    containerTrackingColumns,
    String(selectedCompany?.id ?? ""),
    "container-tracking",
    t("factory-production.containerColumnFilters")
  );
  const visible = rules.filteredRows;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2 flex-wrap">
        <SearchField
          value={search}
          onValueChange={setSearch}
          placeholder={t("factory-production.searchContainerCustomerInvoice")}
          wrapperClassName="flex-1 min-w-[200px] max-w-sm"
          data-testid="input-tracking-search"
        />
        <span className="text-xs text-muted-foreground">
          {tNode("factory-production.containers", { count: visible.length })}
        </span>
        <RowsExportMenu
          title={t("factory-production.containerTracking")}
          rows={visible}
          columns={exportColumns(visible, projection)}
          resource="factory.customer_orders"
          className="ms-auto"
          data-testid="button-export-container-tracking"
        />
      </div>

      {rules.controls}
      {isLoading ? (
        <div className="flex flex-col gap-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      ) : isError && !allRowsData ? (
        <ErrorState onAction={() => void refetch()} actionLabel={t("factory-production.tryAgain")} />
      ) : visible.length === 0 ? (
        <NoVerifiedOrFinalizedSection allRows={allRows} />
      ) : (
        <DataTable
          rows={visible}
          rowKey={(row) => row.id}
          rowProps={(row) => ({ "data-testid": `row-container-tracking-${row.id}` })}
          columns={trackingColumns(projection.currencyCode)}
        />
      )}
    </div>
  );
}

function NoVerifiedOrFinalizedSection({ allRows }: { allRows: InvoiceContainerRow[] }) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <EmptyState
      icon={Ship}
      title={
        allRows.length === 0
          ? t("factory-production.noVerifiedOrFinalized")
          : t("factory-production.noContainersMatchYour2")
      }
    />
  );
}
