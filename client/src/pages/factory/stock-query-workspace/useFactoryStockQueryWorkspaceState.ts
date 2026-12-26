import { useInventoryScope } from "@/hooks/useInventoryScope";
import { scopedHistoryViewState } from "@/hooks/use-history-view-state";
// Extracted from ./FactoryStockQueryWorkspace.tsx to keep that module under the source-size cap.
import { useEffect, useMemo } from "react";
import { getDefaultPeriodValue, type PeriodFilterValue, type PeriodPreset } from "@/components/ui/period-filter";
import { useFactoryMhdView } from "@/hooks/use-factory-mhd-view";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { useCompany } from "@/contexts/CompanyContext";
import { assertCompanyReadSnapshot, captureCompanyReadSnapshot } from "@/lib/companyCacheScope";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { downloadBlob } from "@/lib/downloadBlob";
import { exportFileName } from "@/lib/exportFile";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";

const useView = scopedHistoryViewState("factory-stock-query");

interface Option {
  id: number;
  name: string;
}

/** A location in the filter; archived ones (active false) are hidden unless asked for. */
export interface LocationOption extends Option {
  active?: boolean;
}

export interface LocationSummary {
  id: number | null;
  name: string;
  bales: number;
  kg: number;
}

export interface Product {
  id: number;
  name: string;
  code: string;
  categoryId: number | null;
  categoryName: string;
  bales: number;
  kg: number;
  soldBales: number;
  soldKg: number;
  salesValue: number;
  locations: LocationSummary[];
}

export interface Sale {
  productId: number;
  orderId: number;
  invoiceNumber: string;
  date: string;
  containerNumber: string | null;
  customerId: number;
  customerName: string;
  qty: number;
  kg: number;
  total: number;
  pricePerBale: number;
}

interface Report {
  products: Product[];
  sales: Sale[];
  locations: LocationOption[];
  customers: Option[];
  categories: Option[];
  containers: string[];
}

export type DisplayColumn = "category" | "bales" | "kg" | "soldBales" | "salesValue";

const numberFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

const moneyFormat = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export const fmt = (n: number) => numberFormat.format(n || 0);

export const money = (n: number) => moneyFormat.format(n || 0);

const csvSafe = (value: string | number) => {
  const text = String(value ?? "");
  return '"' + (/^[\s]*[=+\-@]/.test(text) ? "'" : "") + text.replace(/"/g, '""') + '"';
};

export function exportCsv(rows: (string | number)[][]) {
  const csv = rows.map((row) => row.map(csvSafe).join(",")).join("\r\n");
  downloadBlob(
    new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }),
    exportFileName("factory stock query sales", "csv")
  );
}

export const label = "block mb-1.5 text-xs font-semibold text-muted-foreground";

export function useFactoryStockQueryWorkspaceState() {
  const mhd = useFactoryMhdView();
  const { selectedCompany, scopeReady } = useInventoryScope();
  const { formatDisplayDate } = useDateFormat();
  const [, navigate] = useLocation();
  const [search, setSearch] = useView("search", "");
  const [from, setFrom] = useView("from", "");
  const [to, setTo] = useView("to", "");
  const [periodPreset, setPeriodPreset] = useView<PeriodPreset>("periodPreset", "custom");
  // History keeps the original bounds. A relative label only describes them
  // while they still match that preset in the current calendar period.
  const namedPeriod = getDefaultPeriodValue(periodPreset);
  const displayedPreset = namedPeriod.fromDate === from && namedPeriod.toDate === to ? periodPreset : "custom";
  const [location, setLocation] = useView("location", "");
  const [customer, setCustomer] = useView("customer", "");
  const [container, setContainer] = useView("container", "");
  const [category, setCategory] = useView("category", "");
  const [sort, setSort] = useView("sort", "name");
  const [selectedId, setSelectedId] = useView<number | null>("selectedId", null);
  const [visible, setVisible] = useView<Record<DisplayColumn, boolean>>("visible", {
    category: true,
    bales: true,
    kg: true,
    soldBales: true,
    salesValue: true,
  });

  const params = useMemo(() => {
    const p = new URLSearchParams();
    if (from) p.set("from", from);
    if (to) p.set("to", to);
    if (location) p.set("locationId", location);
    if (customer) p.set("customerId", customer);
    if (container) p.set("container", container);
    // Category is filtered on the client so the full category picker remains available.
    return p.toString();
  }, [from, to, location, customer, container]);

  const report = useStockQueryReport(selectedCompany, params, scopeReady);
  const { isFetching, error, refetch } = report;
  const isLoading = !scopeReady || report.isLoading || isFetching;
  const data =
    scopeReady && report.isSuccess && !report.isPlaceholderData && !isFetching && !error ? report.data : undefined;

  const products = useMemo(() => {
    const q = search.trim().toLowerCase();
    const found = (data?.products ?? []).filter(
      (p) =>
        (!q ||
          [p.code, p.name, mhd.nameFor(p.code, p.name), p.categoryName].some((v) => v.toLowerCase().includes(q))) &&
        (!category || String(p.categoryId ?? 0) === category)
    );
    return [...found].sort((a, b) => {
      if (sort === "stock") return b.kg - a.kg || a.name.localeCompare(b.name);
      if (sort === "sales") return b.salesValue - a.salesValue || a.name.localeCompare(b.name);
      if (sort === "sold") return b.soldBales - a.soldBales || a.name.localeCompare(b.name);
      return a.name.localeCompare(b.name);
    });
  }, [data?.products, search, category, sort, mhd]);

  const displayedProducts = mhd.sortRows(products, (p) => p.code);

  useEffect(() => {
    if (!data?.products || (selectedId != null && products.some((p) => p.id === selectedId))) return;
    setSelectedId(products[0]?.id ?? null);
  }, [data?.products, products, selectedId, setSelectedId]);

  const selected = products.find((p) => p.id === selectedId) ?? null;
  const visibleIds = useMemo(() => new Set(products.map((p) => p.id)), [products]);
  const sales = useMemo(
    () => (data?.sales ?? []).filter((s) => visibleIds.has(s.productId)),
    [data?.sales, visibleIds]
  );
  const itemSales = useMemo(() => sales.filter((s) => s.productId === selectedId), [sales, selectedId]);
  const totalStock = products.reduce((s, p) => s + p.kg, 0);
  const totalBales = products.reduce((s, p) => s + p.bales, 0);
  const totalSold = sales.reduce((s, row) => s + row.qty, 0);
  const totalSoldKg = sales.reduce((s, row) => s + row.kg, 0);
  const totalSalesValue = sales.reduce((s, row) => s + row.total, 0);
  const dateDisplay = (value: string) => {
    if (!value) return "—";
    const date = new Date(value.slice(0, 10) + "T12:00:00");
    return Number.isNaN(date.getTime()) ? value : formatDisplayDate(date);
  };
  const setPeriod = ({ fromDate, toDate, preset }: PeriodFilterValue) => {
    setFrom(fromDate);
    setTo(toDate);
    setPeriodPreset(preset);
  };
  const clear = () => {
    setSearch("");
    setPeriod({ fromDate: "", toDate: "", preset: "all_time" });
    setLocation("");
    setCustomer("");
    setContainer("");
    setCategory("");
    setSort("name");
  };

  const trend = useMemo(() => {
    const grouped = new Map<string, number>();
    for (const s of itemSales) grouped.set(s.date.slice(0, 10), (grouped.get(s.date.slice(0, 10)) ?? 0) + s.qty);
    return [...grouped.entries()].sort((a, b) => a[0].localeCompare(b[0])).slice(-10);
  }, [itemSales]);
  const maxTrend = Math.max(1, ...trend.map(([, value]) => value));
  // Header rules reset when the company or the server-side report filters change.
  const filterScope = JSON.stringify([selectedCompany?.id, selectedCompany?.role, params]);
  const queryStatus = { error, isFetching, isLoading, refetch };
  return {
    filterScope,
    category,
    clear,
    container,
    customer,
    data,
    dateDisplay,
    displayedProducts,
    ...queryStatus,
    from,
    itemSales,
    location,
    maxTrend,
    mhd,
    navigate,
    periodPreset: from || to ? displayedPreset : "all_time",
    products,
    sales,
    search,
    selected,
    selectedId,
    setCategory,
    setContainer,
    setCustomer,
    setLocation,
    setPeriod,
    setSearch,
    setSelectedId,
    setSort,
    setVisible,
    sort,
    to,
    totalBales,
    totalSalesValue,
    totalSold,
    totalSoldKg,
    totalStock,
    trend,
    visible,
  };
}

function useStockQueryReport(
  selectedCompany: ReturnType<typeof useCompany>["selectedCompany"],
  params: string,
  scopeReady: boolean
) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  return useQuery<Report>({
    queryKey: ["/api/factory/stock-query-report", selectedCompany?.id, params, selectedCompany?.role],
    enabled: scopeReady,
    queryFn: async ({ signal }) => {
      const snapshot = captureCompanyReadSnapshot();
      assertCompanyReadSnapshot(snapshot);
      const response = await fetch(`/api/factory/stock-query-report${params ? "?" + params : ""}`, {
        credentials: "include",
        cache: "no-store",
        signal,
      });
      if (!response.ok) throw new Error(t("factory-stock.unableToLoadFactory"));
      const payload = await response.json();
      assertCompanyReadSnapshot(snapshot);
      if (
        !payload ||
        !Array.isArray(payload.products) ||
        !Array.isArray(payload.sales) ||
        !Array.isArray(payload.locations) ||
        !Array.isArray(payload.customers) ||
        !Array.isArray(payload.categories) ||
        !Array.isArray(payload.containers) ||
        payload.products.some(
          (product: Product) =>
            !product ||
            !Array.isArray(product.locations) ||
            product.locations.some(
              (location) =>
                !location ||
                typeof location.name !== "string" ||
                !Number.isFinite(location.bales) ||
                !Number.isFinite(location.kg)
            ) ||
            new Set(product.locations.map((location) => location.id)).size !== product.locations.length
        )
      ) {
        throw new Error(t("factory-stock.stockQueryResponseIs"));
      }
      return payload;
    },
  });
}
