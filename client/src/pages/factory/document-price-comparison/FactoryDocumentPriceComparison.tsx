import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { ArrowRightLeft, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { useOptionalCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import type { FactoryMyAccess } from "@shared/apiTypes";
import { summarizeComparison, type ComparisonKind } from "./factoryDocumentPriceComparison";
import { FactoryComparisonFilters } from "./FactoryComparisonFilterBar";
import { comparisonFilterMetadata, defaultComparisonFilters, filterComparisonRows } from "./factoryComparisonFilters";
import { useComparisonQueries, type ComparisonAccess } from "./factoryDocumentPriceComparisonQueries";
import {
  ComparisonSummaryCards,
  ComparisonTable,
  comparisonReportColumns,
  fmt,
} from "./FactoryDocumentPriceComparisonParts";
import { API } from "@/lib/api/endpoints";

const restrictedFields = [
  "hide_proforma_price",
  "hide_export_selling_price",
  "inventory_sell_price",
  "inventory_sell_value",
  "hide_all_costs",
];
function useComparisonAccess(kind: ComparisonKind): ComparisonAccess {
  const selectedCompany = useOptionalCompany()?.selectedCompany;
  const companyId = selectedCompany?.id;
  const access = useQuery<FactoryMyAccess>({
    queryKey: companyQueryKey(API.factory.myAccess.path, companyId, "price-comparison"),
    enabled: Boolean(companyId),
    staleTime: 0,
    refetchOnMount: "always",
  });
  const tab = kind === "proforma" ? "hide_invoicing_proformas_tab" : "hide_invoicing_invoices_tab";
  const allowed =
    !!companyId &&
    access.isSuccess && !access.isFetching &&
    access.data?.companyId === companyId &&
    access.data.hasFactoryAccess === true &&
    access.data.fullAccess === true &&
    !access.data.hideAllCosts &&
    ![...restrictedFields, tab].some((field) => access.data?.hiddenCostFields.includes(field));
  return { companyId, allowed, pending: !!companyId && (access.isPending || access.isFetching) };
}
function comparisonUrl(kind: ComparisonKind, id?: number) {
  return (
    "/factory/invoicing?tab=" +
    (kind === "proforma" ? "proformas" : "invoices") +
    (id ? "&compareKind=" + kind + "&compareId=" + id : "")
  );
}
export function FactoryDocumentCompareButton({ kind, id }: { kind: ComparisonKind; id: number }) {
  const { allowed } = useComparisonAccess(kind);
  if (!allowed || !Number.isSafeInteger(id) || id <= 0) return null;
  return (
    <Button
      variant="outline"
      size="sm"
      data-testid={`button-compare-${kind}-${id}`}
      title="Open price comparison in a new tab"
      onClick={(event) => {
        event.stopPropagation();
        window.open(comparisonUrl(kind, id), "_blank", "noopener,noreferrer");
      }}
    >
      <ArrowRightLeft className="me-1 h-4 w-4" /> Compare
    </Button>
  );
}

type ComparisonQueries = ReturnType<typeof useComparisonQueries>;

/** The filtered rows, their totals, and the export/table columns and footer. */
function useComparisonView(
  kind: ComparisonKind,
  queries: ComparisonQueries,
  filters: ReturnType<typeof defaultComparisonFilters>
) {
  const { data, categoryNames } = queries;
  const visibleRows = useMemo(
    () => filterComparisonRows(data?.rows ?? [], filters, categoryNames),
    [data, filters, categoryNames]
  );
  const shown = useMemo(() => summarizeComparison(visibleRows), [visibleRows]);
  const filtered = !!data && shown.rows.length !== data.rows.length;
  const totalLabel = (filtered ? "FILTERED " : "") + (shown.complete ? "TOTAL" : "MATCHED TOTAL");
  const columns = comparisonReportColumns(kind, categoryNames);
  const footer = data
    ? [
        "",
        totalLabel,
        shown.complete ? shown.quantity : null,
        null,
        null,
        shown.matchedDocument,
        shown.currentTotal,
      ].concat([shown.difference, null, null, shown.complete ? "Complete" : "Partial"])
    : undefined;
  const metadata = data
    ? [
        { label: "Compared at (UTC)", value: data.comparedAt },
        { label: "Basis", value: "Merchandise only; gain / shortfall = current value minus document value" },
        { label: "Coverage", value: shown.complete ? "Complete" : `Partial: ${shown.unmatched} unresolved lines` },
        { label: "Lines", value: `${shown.rows.length} of ${data.rows.length}` },
        ...comparisonFilterMetadata(filters, categoryNames),
      ]
    : [];
  return { visibleRows, shown, filtered, totalLabel, columns, footer, metadata };
}

/** The loading, error or unavailable screen to show instead of the report, if any. */
function comparisonStatus(q: ComparisonQueries, allowed: boolean) {
  const retry = () => void q.refresh();
  if (q.loading)
    return <LoadingState title="Loading comparison…" description="Retrieving document and selling prices." />;
  if (allowed && q.settings.isError) {
    return (
      <ErrorState
        title="Unable to load comparison settings"
        description={q.settings.error.message}
        actionLabel="Refresh prices"
        onAction={retry}
      />
    );
  }
  if (!q.priceVisible) {
    return (
      <ErrorState
        title="Price comparison unavailable"
        description="Price comparison is unavailable or restricted for this company."
      />
    );
  }
  if (q.report.isError) {
    return (
      <ErrorState
        title="Unable to load comparison"
        description={q.report.error.message}
        actionLabel="Refresh prices"
        onAction={retry}
      />
    );
  }
  return null;
}

function ComparisonBody(props: {
  documentName: string;
  queries: ComparisonQueries;
  view: ReturnType<typeof useComparisonView>;
  filters: ReturnType<typeof defaultComparisonFilters>;
  onFilters: (filters: ReturnType<typeof defaultComparisonFilters>) => void;
  allowed: boolean;
}) {
  const { queries: q, view, documentName } = props;
  const status = comparisonStatus(q, props.allowed);
  if (status) return status;
  if (!q.data) return <EmptyState title="No comparison data" />;
  const { shown } = view;
  return (
    <>
      <ComparisonSummaryCards documentName={documentName} shown={shown} />
      {shown.rows.length > 0 && !shown.complete && (
        <p className="rounded-md border border-warning-soft-border p-3 text-sm">
          Incomplete comparison: {shown.unmatched} unresolved line(s). Totals cover matched lines only; no overall
          winning/losing verdict.
        </p>
      )}
      <FactoryComparisonFilters
        rows={q.data.rows}
        visibleCount={view.visibleRows.length}
        filters={props.filters}
        onChange={props.onFilters}
        names={q.categoryNames}
      />
      {view.filtered && (
        <p className="text-sm text-muted-foreground">
          Filtered totals below · Full document matched gain / shortfall: {fmt(q.data.difference)} ({q.data.unmatched}{" "}
          unresolved lines).
        </p>
      )}
      {q.categories.isError && (
        <p className="text-xs text-muted-foreground">Category names unavailable; category IDs remain filterable.</p>
      )}
      <ComparisonTable
        rows={view.visibleRows}
        columns={view.columns}
        shown={shown}
        totalLabel={view.totalLabel}
        categoryNames={q.categoryNames}
      />
    </>
  );
}

function RefreshPricesButton({ queries, allowed }: { queries: ComparisonQueries; allowed: boolean }) {
  const refreshing = !!queries.data && queries.report.isFetching;
  return (
    <Button
      variant="outline"
      size="sm"
      onClick={() => void queries.refresh()}
      disabled={!allowed || queries.settings.isFetching || queries.report.isFetching}
    >
      <RefreshCw className={`me-1 h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />{" "}
      {refreshing ? "Refreshing…" : "Refresh prices"}
    </Button>
  );
}

function ComparisonExport(props: {
  kind: ComparisonKind;
  queries: ComparisonQueries;
  view: ReturnType<typeof useComparisonView>;
}) {
  const { data } = props.queries;
  const { view } = props;
  if (!data || !view.footer) return null;
  return (
    <RowsExportMenu
      title={`${props.kind} ${data.label} price comparison`}
      sheetName="Price comparison"
      rows={view.visibleRows}
      columns={view.columns}
      footer={view.footer}
      currencyCode="USD"
      resource="factory.customer_orders"
      filters={view.metadata}
      data-testid="button-export-price-comparison"
    />
  );
}

export default function FactoryDocumentPriceComparison({ kind, id }: { kind: ComparisonKind; id: number }) {
  const [, navigate] = useLocation();
  const access = useComparisonAccess(kind);
  const [filters, setFilters] = useState(defaultComparisonFilters);
  useEffect(() => setFilters(defaultComparisonFilters()), [access.companyId, kind, id]);
  const queries = useComparisonQueries(kind, id, access);
  const view = useComparisonView(kind, queries, filters);
  const { data } = queries;
  const refreshing = !!data && queries.report.isFetching;
  const documentName = kind === "proforma" ? "Proforma" : "Invoice";
  return (
    <div className="h-full min-w-0 overflow-auto p-3 sm:p-4 space-y-4">
      <PageHeader
        title={`Price comparison${data ? " — " + data.label : ""}`}
        subtitle={`${documentName} value versus current factory selling prices`}
        onBack={() => navigate(comparisonUrl(kind))}
        showCursorNavButtons={false}
      >
        <RefreshPricesButton queries={queries} allowed={access.allowed} />
        {!refreshing && <ComparisonExport kind={kind} queries={queries} view={view} />}
      </PageHeader>
      <ComparisonBody
        documentName={documentName}
        queries={queries}
        view={view}
        filters={filters}
        onFilters={setFilters}
        allowed={access.allowed}
      />
    </div>
  );
}
