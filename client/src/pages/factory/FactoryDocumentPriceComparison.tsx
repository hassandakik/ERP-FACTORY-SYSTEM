import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { ArrowLeft, ArrowRightLeft, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/PageHeader";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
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
  type CatalogPrice,
  type ComparisonKind,
  type ComparisonRow,
} from "./factoryDocumentPriceComparison";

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

const columns: RowsExportColumn<ComparisonRow>[] = [
  { header: "Article", value: (r) => r.articleCode },
  { header: "Item", value: (r) => r.name },
  { header: "Qty", value: (r) => r.quantity, type: "count" },
  { header: "Document / bale", value: (r) => r.documentUnit, type: "unit-price" },
  { header: "Current / bale", value: (r) => r.currentUnit, type: "unit-price" },
  { header: "Document value", value: (r) => r.documentAmount, type: "money" },
  { header: "Current value", value: (r) => r.currentAmount, type: "money" },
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
  const footer = data
    ? [
        "",
        data.complete ? "TOTAL" : "MATCHED TOTAL",
        data.complete ? data.quantity : null,
        null,
        null,
        data.matchedDocument,
        data.currentTotal,
        data.difference,
        data.complete ? "Complete" : "Partial",
      ]
    : undefined;

  return (
    <div className="h-full overflow-auto p-4 space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" onClick={back}>
          <ArrowLeft className="mr-1 h-4 w-4" /> Back
        </Button>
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
            rows={data.rows}
            columns={columns}
            footer={footer}
            currencyCode="USD"
            resource="factory.customer_orders"
            filters={[
              { label: "Compared at (UTC)", value: data.comparedAt },
              { label: "Basis", value: "Merchandise only; current catalogue price per bale" },
              { label: "Coverage", value: data.complete ? "Complete" : `Partial: ${data.unmatched} unresolved lines` },
            ]}
            data-testid="button-export-price-comparison"
          />
        )}
      </div>
      <PageHeader
        title={`Price comparison${data ? " — " + data.label : ""}`}
        subtitle="Document merchandise value versus today's factory selling prices"
        showBackButton={false}
      />
      {loading ? (
        <p>Loading comparison…</p>
      ) : allowed && settings.isError ? (
        <p role="alert">{settings.error.message} Refresh prices to try again.</p>
      ) : !priceVisible ? (
        <p role="alert">Price comparison is unavailable or restricted for this company.</p>
      ) : report.isError ? (
        <p role="alert">{report.error.message} Refresh prices to try again.</p>
      ) : data ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: "Document merchandise", value: data.documentTotal },
              { label: "Matched document value", value: data.matchedDocument },
              { label: "Current price value (matched)", value: data.currentTotal },
              { label: "Gain / shortfall (matched)", value: data.difference },
            ].map((item, i) => (
              <div key={item.label} className="rounded-lg border bg-card p-4">
                <div className="text-sm text-muted-foreground">{item.label}</div>
                <div className={`text-xl font-semibold tabular-nums ${i === 3 ? tone(item.value) : ""}`}>
                  {fmt(item.value)}
                </div>
              </div>
            ))}
          </div>
          {!data.complete && (
            <p className="rounded-md border border-amber-500/40 p-3 text-sm">
              Incomplete comparison: {data.unmatched} unresolved line(s). Totals cover matched lines only; no overall
              winning/losing verdict.
            </p>
          )}
          {data.complete && (
            <p className={`font-semibold ${tone(data.difference)}`}>
              {data.difference > 0
                ? "Winning versus current prices"
                : data.difference < 0
                  ? "Losing versus current prices"
                  : "On target"}
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            Positive means the document earns more than current selling prices. Negative means a shortfall. Excludes
            freight, other charges and production costs; not posted accounting profit. Prices read at{" "}
            {new Date(data.comparedAt).toLocaleString()}.
          </p>
          <div className="rounded-lg border overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  {columns.map((c) => (
                    <TableHead key={c.header}>{c.header}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.rows.map((r, i) => (
                  <TableRow key={i}>
                    <TableCell>{r.articleCode}</TableCell>
                    <TableCell>{r.name}</TableCell>
                    <TableCell>{r.quantity ?? "—"}</TableCell>
                    <TableCell>{fmt(r.documentUnit)}</TableCell>
                    <TableCell>{fmt(r.currentUnit)}</TableCell>
                    <TableCell>{fmt(r.documentAmount)}</TableCell>
                    <TableCell>{fmt(r.currentAmount)}</TableCell>
                    <TableCell className={tone(r.difference)}>{fmt(r.difference)}</TableCell>
                    <TableCell>{r.status}</TableCell>
                  </TableRow>
                ))}
                <TableRow className="font-semibold bg-muted/50">
                  <TableCell colSpan={2}>{data.complete ? "TOTAL" : "MATCHED TOTAL"}</TableCell>
                  <TableCell>{data.complete ? data.quantity : "—"}</TableCell>
                  <TableCell colSpan={2} />
                  <TableCell>{fmt(data.matchedDocument)}</TableCell>
                  <TableCell>{fmt(data.currentTotal)}</TableCell>
                  <TableCell className={tone(data.difference)}>{fmt(data.difference)}</TableCell>
                  <TableCell />
                </TableRow>
              </TableBody>
            </Table>
          </div>
        </>
      ) : (
        <p>No comparison data.</p>
      )}
    </div>
  );
}
