import { scopedHistoryViewState } from "@/hooks/use-history-view-state";
import { searchAny } from "@shared/searchNormalization";
import { useQuery } from "@tanstack/react-query";
import { Skeleton } from "@/components/ui/skeleton";
import { DataTable } from "@/components/ui/data-table";
import { ExternalLink, Ship } from "lucide-react";
import { SearchField } from "@/components/ui/search-field";
import { EmptyState, ErrorState } from "@/components/ui/page-state";
import { useUsdReportProjection } from "@/hooks/use-usd-report-projection";
import { formatProjectedUsd } from "@/lib/usdReportProjection";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";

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

function fmtDate(d: string | null | undefined): string {
  if (!d) return "—";
  const plain = d.slice(0, 10);
  const [y, m, day] = plain.split("-");
  if (!y || !m || !day) return "—";
  return `${day}/${m}/${y.slice(2)}`;
}

const INVOICE_STATUS_LABELS: Record<string, string> = {
  VERIFIED: "Verified",
  FINALIZED: "Finalized",
};

function InvoiceStatus({ status }: { status: string }) {
  const colors: Record<string, string> = {
    VERIFIED: "bg-violet-100 text-violet-800 dark:bg-violet-900/30 dark:text-violet-300",
    FINALIZED: "bg-success-soft text-success-soft-foreground",
  };
  const labels = INVOICE_STATUS_LABELS;
  const cls = colors[status] ?? "bg-muted text-muted-foreground";
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-sm text-xs font-medium ${cls}`}>
      {labels[status] ?? status}
    </span>
  );
}

export default function FactoryContainerTracking() {
  const projection = useUsdReportProjection();
  const [search, setSearch] = useView("search", "");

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

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2 flex-wrap">
        <SearchField
          value={search}
          onValueChange={setSearch}
          placeholder="Search container, customer, invoice…"
          wrapperClassName="flex-1 min-w-[200px] max-w-sm"
          data-testid="input-tracking-search"
        />
        <span className="text-xs text-muted-foreground">
          {filtered.length} container{filtered.length !== 1 ? "s" : ""}
        </span>
        <ContainerTrackingExport filtered={filtered} />
      </div>

      {isLoading ? (
        <div className="flex flex-col gap-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      ) : isError && !allRowsData ? (
        <ErrorState onAction={() => void refetch()} actionLabel="Try again" />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Ship}
          title={
            allRows.length === 0
              ? "No verified or finalized invoices with a container number yet"
              : "No containers match your search"
          }
        />
      ) : (
        <DataTable
          rows={filtered}
          rowKey={(row) => row.id}
          rowProps={(row) => ({ "data-testid": `row-container-tracking-${row.id}` })}
          columns={[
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
              header: "Container #",
              phone: "title",
              className: "font-mono font-medium text-sm whitespace-nowrap",
              cellProps: (row) => ({ "data-testid": `text-container-num-${row.id}` }),
              cell: (row) => row.containerNumber,
            },
            {
              id: "customer",
              header: "Customer",
              className: "whitespace-nowrap text-sm",
              cellProps: (row) => ({ "data-testid": `text-customer-${row.id}` }),
              cell: (row) => row.customerName ?? <span className="text-muted-foreground">—</span>,
            },
            {
              id: "invoice",
              header: "Invoice",
              className: "whitespace-nowrap text-sm text-muted-foreground",
              cellProps: (row) => ({ "data-testid": `text-invoice-${row.id}` }),
              cell: (row) => row.invoiceNumber ?? "—",
            },
            {
              id: "cost",
              header: `Cost (${projection.currencyCode})`,
              numeric: true,
              className: "text-sm",
              cellProps: (row) => ({ "data-testid": `text-cost-${row.id}` }),
              cell: (row) =>
                row.grandTotal ? (
                  formatProjectedUsd(projection, row.grandTotal, 0, 2)
                ) : (
                  <span className="text-muted-foreground">—</span>
                ),
            },
            {
              id: "eta",
              header: "ETA",
              className: "whitespace-nowrap text-sm font-medium",
              cellProps: (row) => ({ "data-testid": `text-eta-${row.id}` }),
              cell: (row) =>
                row.eta ? (
                  <span className="text-foreground">{fmtDate(row.eta)}</span>
                ) : (
                  <span className="text-muted-foreground">—</span>
                ),
            },
            {
              id: "status",
              header: "Invoice Status",
              cellProps: (row) => ({ "data-testid": `text-invoice-status-${row.id}` }),
              cell: (row) => <InvoiceStatus status={row.status} />,
            },
            {
              id: "tracking",
              header: "Manual Tracking Link",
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
          ]}
        />
      )}
    </div>
  );
}

function ContainerTrackingExport({ filtered }: { filtered: InvoiceContainerRow[] }) {
  const projection = useUsdReportProjection();
  return (
    <RowsExportMenu
      title="Container Tracking"
      rows={filtered}
      columns={[
        { header: "#", value: (row) => filtered.indexOf(row) + 1, type: "number" },
        { header: "Container #", value: (row) => row.containerNumber },
        { header: "Customer", value: (row) => row.customerName },
        { header: "Invoice", value: (row) => row.invoiceNumber },
        {
          header: `Cost (${projection.currencyCode})`,
          value: (row) => projection.amount(row.grandTotal),
          type: "money",
          numberFormatOptions: { currencyCode: projection.currencyCode },
        },
        { header: "ETA", value: (row) => (row.eta ? fmtDate(row.eta) : null) },
        { header: "Invoice Status", value: (row) => INVOICE_STATUS_LABELS[row.status] ?? row.status },
        { header: "Manual Tracking Link", value: (row) => row.trackingLink },
      ]}
      resource="factory.customer_orders"
      className="ms-auto"
      data-testid="button-export-container-tracking"
    />
  );
}
