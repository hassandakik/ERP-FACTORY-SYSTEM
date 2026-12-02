import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { ArrowRightLeft, RefreshCw, FileText, CircleCheck, Tag, TrendingUp, TrendingDown, Minus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/PageHeader";
import { Badge } from "@/components/ui/badge";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { RowsExportMenu, type RowsExportColumn } from "@/components/export/RowsExportMenu";
import { useOptionalCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import type { FactoryMyAccess } from "@shared/apiTypes";
import type { Proforma } from "./factoryproformas/types";
import type { OrderDetail } from "./factoryinvoicedetail/types";
import {
  compareDocument,
  numberOrNull,
  proformaLine,
  summarizeComparison,
  type CatalogPrice,
  type ComparisonKind,
  type ComparisonRow,
} from "./factoryDocumentPriceComparison";
import { FactoryComparisonFilters } from "./FactoryComparisonFilterBar";
import {
  categoryKey,
  categoryLabel,
  comparisonFilterMetadata,
  defaultComparisonFilters,
  filterComparisonRows,
  rangeValue,
} from "./factoryComparisonFilters";

const restrictedFields = [
  "hide_proforma_price",
  "hide_export_selling_price",
  "inventory_sell_price",
  "inventory_sell_value",
  "hide_all_costs",
];
function useComparisonAccess(kind: ComparisonKind) {
  const companyId = useOptionalCompany()?.selectedCompany?.id;
  const access = useQuery<FactoryMyAccess>({
    queryKey: companyQueryKey("/api/factory/my-access", companyId),
    enabled: Boolean(companyId),
    staleTime: 300000,
  });
  const tab = kind === "proforma" ? "hide_invoicing_proformas_tab" : "hide_invoicing_invoices_tab";
  const allowed =
    !!companyId &&
    access.isSuccess &&
    access.data?.companyId === companyId &&
    access.data.hasFactoryAccess === true &&
    access.data.fullAccess === true &&
    !access.data.hideAllCosts &&
    ![...restrictedFields, tab].some((field) => access.data?.hiddenCostFields.includes(field));
  return { companyId, allowed, pending: !!companyId && access.isPending };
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
      <ArrowRightLeft className="mr-1 h-4 w-4" /> Compare
    </Button>
  );
}

async function read<T>(url: string, signal: AbortSignal): Promise<T> {
  // Bound each request and distinguish a timeout from a React Query cancellation.
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal.aborted) cancel();
  else signal.addEventListener("abort", cancel, { once: true });
  const timer = setTimeout(cancel, 25000);
  try {
    const response = await fetch(url, { credentials: "include", cache: "no-store", signal: controller.signal });
    if (!response.ok) throw new Error(`Unable to load comparison data (HTTP ${response.status}).`);
    return await response.json();
  } catch (error) {
    if (controller.signal.aborted && !signal.aborted)
      throw new Error("Comparison request timed out. Refresh prices to retry.", { cause: error });
    if (!signal.aborted && error instanceof Error && error.name === "AbortError") {
      throw new Error("Comparison request was interrupted. Refresh prices to retry.", { cause: error });
    }
    throw error;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", cancel);
  }
}

const comparisonColumns = (kind: ComparisonKind): RowsExportColumn<ComparisonRow>[] => [
  { header: "Article", value: (r) => r.articleCode },
  { header: "Item", value: (r) => r.name },
  { header: "Qty", value: (r) => r.quantity, type: "count" },
  {
    header: kind === "proforma" ? "Proforma Price" : "Invoice Price",
    value: (r) => r.documentUnit,
    type: "unit-price",
  },
  { header: "Selling Price", value: (r) => r.currentUnit, type: "unit-price" },
  { header: kind === "proforma" ? "Proforma Value" : "Invoice Value", value: (r) => r.documentAmount, type: "money" },
  { header: "Selling Value", value: (r) => r.currentAmount, type: "money" },
  { header: "Gain / shortfall", value: (r) => r.difference, type: "money", numberFormatOptions: { colorBySign: true } },
  { header: "Status", value: (r) => r.status },
];
const fmt = (v: number | null) =>
  v === null ? "—" : v.toLocaleString("en-US", { style: "currency", currency: "USD" });
const tone = (v: number | null) =>
  v === null || v === 0 ? "" : v > 0 ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400";

export default function FactoryDocumentPriceComparison({ kind, id }: { kind: ComparisonKind; id: number }) {
  const [, navigate] = useLocation();
  const { allowed, companyId, pending } = useComparisonAccess(kind);
  const [filters, setFilters] = useState(defaultComparisonFilters);
  useEffect(() => setFilters(defaultComparisonFilters()), [companyId, kind, id]);
  const settings = useQuery({
    queryKey: companyQueryKey("factory-document-comparison-settings", companyId),
    queryFn: ({ signal }) => read<{ hideSellingPrice?: boolean }>("/api/factory/settings", signal),
    enabled: allowed,
    staleTime: 60_000,
    refetchOnMount: true,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchInterval: false,
    retry: false,
  });
  const priceVisible = allowed && settings.isSuccess && settings.data.hideSellingPrice !== true;
  const categories = useQuery({
    queryKey: companyQueryKey("factory-document-comparison-categories", companyId),
    queryFn: ({ signal }) => read<{ id: number; name: string }[]>("/api/factory/categories", signal),
    enabled: priceVisible,
    staleTime: 60_000,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const categoryNames = useMemo(
    () => new Map((Array.isArray(categories.data) ? categories.data : []).map((c) => [String(c.id), c.name] as const)),
    [categories.data]
  );
  const report = useQuery({
    // This is a composite, explicitly refreshed snapshot, not a live API family.
    // Keep it out of broad factory transactional invalidation/polling.
    queryKey: companyQueryKey("factory-document-price-comparison", companyId, kind, id),
    enabled: priceVisible && Number.isSafeInteger(id) && id > 0,
    staleTime: 60_000,
    refetchOnMount: true,
    gcTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchInterval: false,
    retry: false,
    queryFn: async ({ signal }) => {
      const path = kind === "proforma" ? "customer-proformas" : "customer-orders";
      const [document, catalog] = await Promise.all([
        read<Proforma | OrderDetail>(`/api/factory/${path}/${id}`, signal),
        read<CatalogPrice[]>("/api/factory/bale-products?profile=picker", signal),
      ]);
      if (
        document.companyId !== companyId ||
        document.id !== id ||
        !Array.isArray(document.lines) ||
        !Array.isArray(catalog)
      ) {
        throw new Error("Comparison data does not match the selected company or document.");
      }
      const lines =
        "name" in document
          ? document.lines.map(proformaLine)
          : document.lines.map((line) => ({
              articleCode: line.articleCode,
              name: line.baleName,
              quantity: numberOrNull(line.qty),
              documentAmount: numberOrNull(line.totalPrice),
            }));
      return {
        ...compareDocument(lines, catalog),
        label: "name" in document ? document.name : document.invoiceNumber || `#${id}`,
        comparedAt: new Date().toISOString(),
      };
    },
  });
  const back = () => navigate(comparisonUrl(kind));
  // Do not replace the report with a loading screen during a background fetch.
  const data = priceVisible && !report.isError ? report.data : undefined;
  const loading =
    pending ||
    (allowed && settings.isPending && settings.isFetching) ||
    (priceVisible && !data && report.isPending && report.isFetching);
  const refreshing = !!data && report.isFetching;
  const refresh = async () => {
    if (!allowed) return;
    if (!priceVisible) {
      await settings.refetch();
      return; // A successful settings read enables the report query automatically.
    }
    await report.refetch({ cancelRefetch: false });
  };
  const visibleRows = useMemo(
    () => filterComparisonRows(data?.rows ?? [], filters, categoryNames),
    [data, filters, categoryNames]
  );
  const shown = useMemo(() => summarizeComparison(visibleRows), [visibleRows]);
  const filtered = !!data && shown.rows.length !== data.rows.length;
  const totalLabel = (filtered ? "FILTERED " : "") + (shown.complete ? "TOTAL" : "MATCHED TOTAL");
  const columns = comparisonColumns(kind);
  const documentName = kind === "proforma" ? "Proforma" : "Invoice";
  const reportColumns: RowsExportColumn<ComparisonRow>[] = [
    ...columns.slice(0, 8),
    {
      header: "Difference / bale",
      value: (r) => rangeValue(r, "unitDifference"),
      type: "unit-price",
      numberFormatOptions: { colorBySign: true },
    },
    { header: "Category", value: (r) => categoryLabel(categoryKey(r), categoryNames) },
    columns[8],
  ];
  const footer = data
    ? [
        "",
        totalLabel,
        shown.complete ? shown.quantity : null,
        null,
        null,
        shown.matchedDocument,
        shown.currentTotal,
        shown.difference,
        null,
        null,
        shown.complete ? "Complete" : "Partial",
      ]
    : undefined;

  return (
    <div className="h-full min-w-0 overflow-auto p-3 sm:p-4 space-y-4">
      <PageHeader
        title={`Price comparison${data ? " — " + data.label : ""}`}
        subtitle={`${documentName} value versus current factory selling prices`}
        onBack={back}
        showCursorNavButtons={false}
      >
        <Button
          variant="outline"
          size="sm"
          onClick={() => void refresh()}
          disabled={!allowed || settings.isFetching || report.isFetching}
        >
          <RefreshCw className={`mr-1 h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />{" "}
          {refreshing ? "Refreshing…" : "Refresh prices"}
        </Button>
        {data && footer && !refreshing && (
          <RowsExportMenu
            title={`${kind} ${data.label} price comparison`}
            sheetName="Price comparison"
            rows={visibleRows}
            columns={reportColumns}
            footer={footer}
            currencyCode="USD"
            resource="factory.customer_orders"
            filters={[
              { label: "Compared at (UTC)", value: data.comparedAt },
              { label: "Basis", value: "Merchandise only; gain / shortfall = current value minus document value" },
              {
                label: "Coverage",
                value: shown.complete ? "Complete" : `Partial: ${shown.unmatched} unresolved lines`,
              },
              { label: "Lines", value: `${shown.rows.length} of ${data.rows.length}` },
              ...comparisonFilterMetadata(filters, categoryNames),
            ]}
            data-testid="button-export-price-comparison"
          />
        )}
      </PageHeader>
      {loading ? (
        <LoadingState title="Loading comparison…" description="Retrieving document and selling prices." />
      ) : allowed && settings.isError ? (
        <ErrorState
          title="Unable to load comparison settings"
          description={settings.error.message}
          actionLabel="Refresh prices"
          onAction={() => void refresh()}
        />
      ) : !priceVisible ? (
        <ErrorState
          title="Price comparison unavailable"
          description="Price comparison is unavailable or restricted for this company."
        />
      ) : report.isError ? (
        <ErrorState
          title="Unable to load comparison"
          description={report.error.message}
          actionLabel="Refresh prices"
          onAction={() => void refresh()}
        />
      ) : data ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: documentName + " Value", value: shown.rows.length ? shown.documentTotal : null, icon: FileText },
              {
                label: "Matched " + documentName + " Value",
                value: shown.rows.length ? shown.matchedDocument : null,
                icon: CircleCheck,
              },
              { label: "Selling Value (matched)", value: shown.rows.length ? shown.currentTotal : null, icon: Tag },
              {
                label: "Gain / shortfall (matched)",
                value: shown.rows.length ? shown.difference : null,
                icon: shown.difference > 0 ? TrendingUp : shown.difference < 0 ? TrendingDown : Minus,
              },
            ].map((item, i) => (
              <div key={item.label} className="min-w-0 rounded-xl border bg-card p-4 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-sm font-medium text-muted-foreground">{item.label}</div>
                  <span
                    className={`shrink-0 rounded-lg bg-muted p-2 ${i === 3 ? tone(item.value) : "text-muted-foreground"}`}
                  >
                    <item.icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                </div>
                <div
                  className={`mt-2 break-words text-2xl font-bold tracking-tight tabular-nums ${i === 3 ? tone(item.value) : ""}`}
                >
                  {fmt(item.value)}
                </div>
              </div>
            ))}
          </div>
          {shown.rows.length > 0 && !shown.complete && (
            <p className="rounded-md border border-amber-500/40 p-3 text-sm">
              Incomplete comparison: {shown.unmatched} unresolved line(s). Totals cover matched lines only; no overall
              winning/losing verdict.
            </p>
          )}
          <FactoryComparisonFilters
            rows={data.rows}
            visibleCount={visibleRows.length}
            filters={filters}
            onChange={setFilters}
            names={categoryNames}
          />
          {filtered && (
            <p className="text-sm text-muted-foreground">
              Filtered totals below · Full document matched gain / shortfall: {fmt(data.difference)} ({data.unmatched}{" "}
              unresolved lines).
            </p>
          )}
          {categories.isError && (
            <p className="text-xs text-muted-foreground">Category names unavailable; category IDs remain filterable.</p>
          )}
          <section className="min-w-0 space-y-2" aria-label="Price comparison details">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <h2 className="text-base font-semibold">Item comparison</h2>
              <span className="text-xs text-muted-foreground">{visibleRows.length} items</span>
            </div>
            <Table
              maxHeight="clamp(14rem, 60dvh, 52rem)"
              mobileLayout="scroll"
              minimumWidth="1190px"
              density="comfortable"
              wrapperClassName="touch-auto rounded-xl bg-card shadow-sm"
              className="table-fixed border-separate border-spacing-0 [&_th]:border-b [&_td]:border-b [&_th]:whitespace-normal [&_th]:leading-tight [&_th]:px-3 [&_td]:px-3 [&_td]:leading-snug"
              scrollLabel="Price comparison items"
              scrollDescription="Scroll vertically and horizontally; column headers and totals stay visible."
            >
              <colgroup>
                {[9, 18, 4, 8, 8, 9, 9, 9, 8, 8, 10].map((width, i) => (
                  <col key={i} style={{ width: width + "%" }} />
                ))}
              </colgroup>
              <TableHeader className="shadow-[0_1px_0_hsl(var(--border))]">
                <TableRow className="bg-muted hover:bg-muted">
                  {reportColumns.map((c, i) => (
                    <TableHead key={c.header} className={i >= 2 && i <= 8 ? "text-right" : undefined}>
                      {c.header}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {visibleRows.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={reportColumns.length} className="text-center text-muted-foreground">
                      No lines match these filters.
                    </TableCell>
                  </TableRow>
                )}
                {visibleRows.map((r, i) => (
                  <TableRow key={i}>
                    <TableCell className="font-medium text-muted-foreground">{r.articleCode}</TableCell>
                    <TableCell className="font-semibold">{r.name}</TableCell>
                    <TableCell className="text-right">{r.quantity ?? "—"}</TableCell>
                    <TableCell className="text-right">{fmt(r.documentUnit)}</TableCell>
                    <TableCell className="text-right">{fmt(r.currentUnit)}</TableCell>
                    <TableCell className="text-right">{fmt(r.documentAmount)}</TableCell>
                    <TableCell className="text-right">{fmt(r.currentAmount)}</TableCell>
                    <TableCell className={"text-right font-semibold " + tone(r.difference)}>
                      {fmt(r.difference)}
                    </TableCell>
                    <TableCell className={"text-right " + tone(r.difference)}>
                      {fmt(rangeValue(r, "unitDifference"))}
                    </TableCell>
                    <TableCell>{categoryLabel(categoryKey(r), categoryNames)}</TableCell>
                    <TableCell>
                      <Badge
                        variant="outline"
                        className={`max-w-full whitespace-normal break-words leading-tight ${tone(r.difference)}`}
                      >
                        {r.status}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
              {visibleRows.length > 0 && (
                <TableFooter className="sticky bottom-0 z-30 bg-muted shadow-[0_-1px_0_hsl(var(--border))]">
                  <TableRow className="font-bold bg-muted hover:bg-muted [&>td]:py-3">
                    <TableCell colSpan={2}>{totalLabel}</TableCell>
                    <TableCell className="text-right">{shown.complete ? shown.quantity : "—"}</TableCell>
                    <TableCell />
                    <TableCell />
                    <TableCell className="text-right">{fmt(shown.matchedDocument)}</TableCell>
                    <TableCell className="text-right">{fmt(shown.currentTotal)}</TableCell>
                    <TableCell className={"text-right " + tone(shown.difference)}>{fmt(shown.difference)}</TableCell>
                    <TableCell />
                    <TableCell />
                    <TableCell />
                  </TableRow>
                </TableFooter>
              )}
            </Table>
          </section>
        </>
      ) : (
        <EmptyState title="No comparison data" />
      )}
    </div>
  );
}
