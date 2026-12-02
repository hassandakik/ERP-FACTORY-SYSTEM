import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { ArrowLeft, ArrowRightLeft, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/PageHeader";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { RowsExportMenu, type RowsExportColumn } from "@/components/export/RowsExportMenu";
import { useOptionalCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import type { FactoryMyAccess } from "@shared/apiTypes";
import type { Proforma } from "./factoryproformas/types";
import type { OrderDetail } from "./factoryinvoicedetail/types";
import { compareDocument, numberOrNull, proformaLine, summarizeComparison, type CatalogPrice, type ComparisonKind, type ComparisonRow } from "./factoryDocumentPriceComparison";
import { FactoryComparisonFilters } from "./FactoryComparisonFilterBar";
import { categoryKey, categoryLabel, comparisonFilterMetadata, defaultComparisonFilters, filterComparisonRows, rangeValue } from "./factoryComparisonFilters";

const restrictedFields = ["hide_proforma_price", "hide_export_selling_price", "inventory_sell_price", "inventory_sell_value", "hide_all_costs"];
function useComparisonAccess(kind: ComparisonKind) {
  const companyId = useOptionalCompany()?.selectedCompany?.id;
  const access = useQuery<FactoryMyAccess>({
    queryKey: companyQueryKey("/api/factory/my-access", companyId),
    enabled: Boolean(companyId), staleTime: 300000,
  });
  const tab = kind === "proforma" ? "hide_invoicing_proformas_tab" : "hide_invoicing_invoices_tab";
  const allowed = !!companyId && access.isSuccess && access.data?.companyId === companyId &&
    access.data.hasFactoryAccess === true && access.data.fullAccess === true &&
    !access.data.hideAllCosts && ![...restrictedFields, tab].some(field => access.data?.hiddenCostFields.includes(field));
  return { companyId, allowed, pending: !!companyId && access.isPending };
}
function comparisonUrl(kind: ComparisonKind, id?: number) {
  return "/factory/invoicing?tab=" + (kind === "proforma" ? "proformas" : "invoices") +
    (id ? "&compareKind=" + kind + "&compareId=" + id : "");
}
export function FactoryDocumentCompareButton({ kind, id }: { kind: ComparisonKind; id: number }) {
  const { allowed } = useComparisonAccess(kind);
  if (!allowed || !Number.isSafeInteger(id) || id <= 0) return null;
  return <Button variant="outline" size="sm" data-testid={`button-compare-${kind}-${id}`}
    title="Open price comparison in a new tab"
    onClick={event => { event.stopPropagation(); window.open(comparisonUrl(kind, id), "_blank", "noopener,noreferrer"); }}>
    <ArrowRightLeft className="mr-1 h-4 w-4" /> Compare
  </Button>;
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
    if (controller.signal.aborted && !signal.aborted) throw new Error("Comparison request timed out. Refresh prices to retry.");
    if (!signal.aborted && error instanceof Error && error.name === "AbortError") {
      throw new Error("Comparison request was interrupted. Refresh prices to retry.");
    }
    throw error;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", cancel);
  }
}

const comparisonColumns = (kind: ComparisonKind): RowsExportColumn<ComparisonRow>[] => [
  { header: "Article", value: r => r.articleCode },
  { header: "Item", value: r => r.name },
  { header: "Qty", value: r => r.quantity, type: "count" },
  { header: kind === "proforma" ? "Proforma Price" : "Invoice Price", value: r => r.documentUnit, type: "unit-price" },
  { header: "Selling Price", value: r => r.currentUnit, type: "unit-price" },
  { header: kind === "proforma" ? "Proforma Value" : "Invoice Value", value: r => r.documentAmount, type: "money" },
  { header: "Selling Value", value: r => r.currentAmount, type: "money" },
  { header: "Gain / shortfall", value: r => r.difference, type: "money", numberFormatOptions: { colorBySign: true } },
  { header: "Status", value: r => r.status },
];
const fmt = (v: number | null) => v === null ? "—" : v.toLocaleString("en-US", { style: "currency", currency: "USD" });
const tone = (v: number | null) => v === null || v === 0 ? "" : v > 0 ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400";

export default function FactoryDocumentPriceComparison({ kind, id }: { kind: ComparisonKind; id: number }) {
  const [, navigate] = useLocation();
  const { allowed, companyId, pending } = useComparisonAccess(kind);
  const [filters, setFilters] = useState(defaultComparisonFilters);
  useEffect(() => setFilters(defaultComparisonFilters()), [companyId, kind, id]);
  const settings = useQuery({
    queryKey: companyQueryKey("factory-document-comparison-settings", companyId),
    queryFn: ({ signal }) => read<{ hideSellingPrice?: boolean }>("/api/factory/settings", signal),
    enabled: allowed, staleTime: 60_000, refetchOnMount: true,
    refetchOnWindowFocus: false, refetchOnReconnect: false, refetchInterval: false, retry: false,
  });
  const priceVisible = allowed && settings.isSuccess && settings.data.hideSellingPrice !== true;
  const categories = useQuery({
    queryKey: companyQueryKey("factory-document-comparison-categories", companyId),
    queryFn: ({ signal }) => read<{id:number;name:string}[]>("/api/factory/categories", signal),
    enabled: priceVisible, staleTime: 60_000, retry: false, refetchOnWindowFocus: false,
  });
  const categoryNames = useMemo(() => new Map((Array.isArray(categories.data) ? categories.data : []).map(c => [String(c.id), c.name] as const)), [categories.data]);
  const report = useQuery({
    // This is a composite, explicitly refreshed snapshot, not a live API family.
    // Keep it out of broad factory transactional invalidation/polling.
    queryKey: companyQueryKey("factory-document-price-comparison", companyId, kind, id),
    enabled: priceVisible && Number.isSafeInteger(id) && id > 0,
    staleTime: 60_000, refetchOnMount: true, gcTime: 5 * 60_000,
    refetchOnWindowFocus: false, refetchOnReconnect: false, refetchInterval: false, retry: false,
    queryFn: async ({ signal }) => {
      const path = kind === "proforma" ? "customer-proformas" : "customer-orders";
      const [document, catalog] = await Promise.all([
        read<Proforma | OrderDetail>(`/api/factory/${path}/${id}`, signal),
        read<CatalogPrice[]>("/api/factory/bale-products?profile=picker", signal),
      ]);
      if (document.companyId !== companyId || document.id !== id || !Array.isArray(document.lines) || !Array.isArray(catalog)) {
        throw new Error("Comparison data does not match the selected company or document.");
      }
      const lines = "name" in document ? document.lines.map(proformaLine) :
        document.lines.map(line => ({
          articleCode: line.articleCode, name: line.baleName, quantity: numberOrNull(line.qty),
          documentAmount: numberOrNull(line.totalPrice),
        }));
      return { ...compareDocument(lines, catalog), label: "name" in document ? document.name : document.invoiceNumber || `#${id}`,
        comparedAt: new Date().toISOString() };
    },
  });
  const back = () => navigate(comparisonUrl(kind));
  // Do not replace the report with a loading screen during a background fetch.
  const data = priceVisible && !report.isError ? report.data : undefined;
  const loading = pending || (allowed && settings.isPending && settings.isFetching) ||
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
  const visibleRows = useMemo(() => filterComparisonRows(data?.rows ?? [], filters, categoryNames), [data, filters, categoryNames]);
  const shown = useMemo(() => summarizeComparison(visibleRows), [visibleRows]);
  const filtered = !!data && shown.rows.length !== data.rows.length;
  const totalLabel = (filtered ? "FILTERED " : "") + (shown.complete ? "TOTAL" : "MATCHED TOTAL");
  const columns = comparisonColumns(kind);
  const documentName = kind === "proforma" ? "Proforma" : "Invoice";
  const reportColumns: RowsExportColumn<ComparisonRow>[] = [
    ...columns.slice(0, 8),
    { header:"Difference / bale", value:r=>rangeValue(r,"unitDifference"), type:"unit-price", numberFormatOptions:{colorBySign:true} },
    { header:"Category", value:r=>categoryLabel(categoryKey(r),categoryNames) },
    columns[8],
  ];
  const footer = data ? ["", totalLabel, shown.complete ? shown.quantity : null, null, null,
    shown.matchedDocument, shown.currentTotal, shown.difference, null, null, shown.complete ? "Complete" : "Partial"] : undefined;

  return <div className="h-full overflow-auto p-4 space-y-4">
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="outline" size="sm" onClick={back}><ArrowLeft className="mr-1 h-4 w-4" /> Back</Button>
      <Button variant="outline" size="sm" onClick={() => void refresh()} disabled={!allowed || settings.isFetching || report.isFetching}>
        <RefreshCw className={`mr-1 h-4 w-4 ${refreshing ? "animate-spin" : ""}`} /> {refreshing ? "Refreshing…" : "Refresh prices"}
      </Button>
      {data && footer && !refreshing && <RowsExportMenu title={`${kind} ${data.label} price comparison`} sheetName="Price comparison"
        rows={visibleRows} columns={reportColumns} footer={footer} currencyCode="USD" resource="factory.customer_orders"
        filters={[{label:"Compared at (UTC)",value:data.comparedAt},{label:"Basis",value:"Merchandise only; gain / shortfall = current value minus document value"},{label:"Coverage",value:shown.complete?"Complete":`Partial: ${shown.unmatched} unresolved lines`},{label:"Lines",value:`${shown.rows.length} of ${data.rows.length}`},...comparisonFilterMetadata(filters,categoryNames)]}
        data-testid="button-export-price-comparison" />}
    </div>
    <PageHeader title={`Price comparison${data ? " — " + data.label : ""}`}
      subtitle={`${documentName} value versus today’s factory selling prices`} showBackButton={false} />
    {loading ? <p>Loading comparison…</p> :
      allowed && settings.isError ? <p role="alert">{settings.error.message} Refresh prices to try again.</p> :
      !priceVisible ? <p role="alert">Price comparison is unavailable or restricted for this company.</p> :
      report.isError ? <p role="alert">{report.error.message} Refresh prices to try again.</p> :
      data ? <>
        <FactoryComparisonFilters rows={data.rows} visibleCount={visibleRows.length} filters={filters} onChange={setFilters} names={categoryNames} />
        {filtered && <p className="text-sm text-muted-foreground">Filtered totals below · Full document matched gain / shortfall: {fmt(data.difference)} ({data.unmatched} unresolved lines).</p>}
        {categories.isError && <p className="text-xs text-muted-foreground">Category names unavailable; category IDs remain filterable.</p>}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label:documentName + " Value", value:shown.rows.length ? shown.documentTotal : null },
            { label:"Matched " + documentName + " Value", value:shown.rows.length ? shown.matchedDocument : null },
            { label:"Selling Value (matched)", value:shown.rows.length ? shown.currentTotal : null },
            { label:"Gain / shortfall (matched)", value:shown.rows.length ? shown.difference : null },
          ].map((item, i) => <div key={item.label} className="rounded-lg border bg-card p-4">
            <div className="text-sm text-muted-foreground">{item.label}</div>
            <div className={`text-xl font-semibold tabular-nums ${i===3?tone(item.value):""}`}>{fmt(item.value)}</div>
          </div>)}
        </div>
        {shown.rows.length > 0 && !shown.complete && <p className="rounded-md border border-amber-500/40 p-3 text-sm">Incomplete comparison: {shown.unmatched} unresolved line(s). Totals cover matched lines only; no overall winning/losing verdict.</p>}
        {shown.complete && <p className={`font-semibold ${tone(shown.difference)}`}>{shown.difference > 0 ? "Current selling value above document" : shown.difference < 0 ? "Current selling value below document" : "On target"}</p>}
        <p className="text-xs text-muted-foreground">Gain / shortfall = current selling value minus document value. Positive means current selling value is higher; negative means it is lower. Excludes freight, other charges and production costs; not posted accounting profit. Prices read at {new Date(data.comparedAt).toLocaleString()}.</p>
        <div className="min-w-0">
          <Table maxHeight="clamp(12rem, 48dvh, 44rem)" mobileLayout="scroll" minimumWidth="1080px" density="compact"
            wrapperClassName="touch-auto border-slate-400 dark:border-slate-500" className="table-fixed border-separate border-spacing-0 [&_th]:border-b [&_td]:border-b [&_th]:border-slate-400 [&_td]:border-slate-400 dark:[&_th]:border-slate-500 dark:[&_td]:border-slate-500 [&_th]:whitespace-normal [&_th]:leading-tight [&_td]:leading-tight [&_td]:py-1.5"
            scrollLabel="Price comparison items" scrollDescription="Scroll vertically and horizontally; column headers and totals stay visible.">
            <colgroup>{[9, 18, 4, 9, 9, 9, 9, 9, 8, 8, 8].map((width,i)=><col key={i} style={{width:width+"%"}}/>)}</colgroup>
            <TableHeader className="shadow-[0_1px_0_hsl(var(--border))]"><TableRow className="bg-muted hover:bg-muted">{reportColumns.map((c,i)=><TableHead key={c.header} className={i>=2 && i<=8?"text-right":undefined}>{c.header}</TableHead>)}</TableRow></TableHeader>
            <TableBody>
              {visibleRows.length === 0 && <TableRow><TableCell colSpan={reportColumns.length} className="text-center text-muted-foreground">No lines match these filters.</TableCell></TableRow>}
              {visibleRows.map((r,i)=><TableRow key={i}>
                <TableCell>{r.articleCode}</TableCell><TableCell className="font-medium">{r.name}</TableCell><TableCell className="text-right">{r.quantity ?? "—"}</TableCell>
                <TableCell className="text-right">{fmt(r.documentUnit)}</TableCell><TableCell className="text-right">{fmt(r.currentUnit)}</TableCell>
                <TableCell className="text-right">{fmt(r.documentAmount)}</TableCell><TableCell className="text-right">{fmt(r.currentAmount)}</TableCell>
                <TableCell className={"text-right "+tone(r.difference)}>{fmt(r.difference)}</TableCell>
                <TableCell className={"text-right "+tone(r.difference)}>{fmt(rangeValue(r,"unitDifference"))}</TableCell>
                <TableCell>{categoryLabel(categoryKey(r),categoryNames)}</TableCell>
                <TableCell>{r.status}</TableCell>
              </TableRow>)}
              </TableBody>
              {visibleRows.length > 0 && <TableFooter className="sticky bottom-0 z-30 bg-muted shadow-[0_-1px_0_hsl(var(--border))]">
              <TableRow className="font-semibold bg-muted hover:bg-muted">
                <TableCell colSpan={2}>{totalLabel}</TableCell><TableCell className="text-right">{shown.complete?shown.quantity:"—"}</TableCell>
                <TableCell/><TableCell/><TableCell className="text-right">{fmt(shown.matchedDocument)}</TableCell><TableCell className="text-right">{fmt(shown.currentTotal)}</TableCell>
                <TableCell className={"text-right "+tone(shown.difference)}>{fmt(shown.difference)}</TableCell><TableCell/><TableCell/><TableCell/>
              </TableRow></TableFooter>}
          </Table>
        </div>
      </> : <p>No comparison data.</p>}
  </div>;
}
