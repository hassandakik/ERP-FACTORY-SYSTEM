import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ExportButton } from "@/components/export/ReportExportMenu";
import { useToast } from "@/hooks/use-toast";
import { downloadFromUrl, exportFileName } from "@/lib/exportFile";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { SearchField } from "@/components/ui/search-field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTable } from "@/components/ui/data-table";
import { cn } from "@/lib/utils";
import { getJson, money, type Brand, type Location, type RetailCatalogFacets } from "./retailInventoryTypes";
import {
  selectClass,
  FilterSelect,
  STATUS_OPTIONS,
  type StockRow,
  type SalesRow,
  type ReportKind,
} from "./RetailVariantReportsParts";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";

/** Exact-variant stock and sales reports by brand, style, color, size, barcode, SKU and location. */
export function RetailVariantReports({
  companyKey,
  assignedLocation,
}: {
  companyKey: number;
  assignedLocation?: number | null;
}) {
  const { t } = useModuleTranslation(retailCatalog);

  const [kind, setKind] = useState<ReportKind>("stock");
  const [exporting, setExporting] = useState(false);
  const { toast } = useToast();
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [brandId, setBrandId] = useState("");
  const [color, setColor] = useState("");
  const [size, setSize] = useState("");
  const [chosenLocationId, setLocationId] = useState("");
  const locationId = assignedLocation ? String(assignedLocation) : chosenLocationId;
  const [status, setStatus] = useState("all");
  const [from, setFrom] = useState(() => new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10));
  const [to, setTo] = useState(() => new Date().toISOString().slice(0, 10));

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(search.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const { data: brands = [] } = useQuery<Brand[]>({
    queryKey: ["retail-brands", companyKey],
    queryFn: () => getJson("/api/retail/brands"),
  });
  const { data: locations = [] } = useQuery<Location[]>({
    queryKey: ["retail-locations", companyKey],
    queryFn: () => getJson(API.locations.list.path),
  });
  const { data: facets } = useQuery<RetailCatalogFacets>({
    queryKey: ["retail-catalog-facets", companyKey],
    queryFn: () => getJson("/api/retail/catalog-facets"),
    staleTime: 60_000,
  });

  const query = useMemo(() => {
    const params = new URLSearchParams();
    if (debounced) params.set("search", debounced);
    if (brandId) params.set("brandId", brandId);
    if (color) params.set("color", color);
    if (size) params.set("size", size);
    if (locationId) params.set("locationId", locationId);
    if (kind === "stock") params.set("status", status);
    if (kind === "sales") {
      params.set("from", new Date(`${from}T00:00:00`).toISOString());
      params.set("to", new Date(`${to}T23:59:59.999`).toISOString());
    }
    return params.toString();
  }, [debounced, brandId, color, size, locationId, status, kind, from, to]);

  const endpoint = kind === "stock" ? "/api/retail/reporting/stock" : "/api/retail/reporting/variant-sales";
  const { data: rows = [], isLoading } = useQuery<Array<StockRow | SalesRow>>({
    queryKey: ["retail-variant-report", companyKey, kind, query],
    queryFn: () => getJson(`${endpoint}?${query}`),
  });

  const exportCsv = async () => {
    setExporting(true);
    try {
      await downloadFromUrl(`${endpoint}?${query}&format=csv`, {
        fileName:
          kind === "stock"
            ? exportFileName("variant stock report", "csv")
            : exportFileName("variant sales report", "csv", { from, to }),
      });
    } catch (error) {
      toast({
        title: t("retail.retailVariantReports.exportFailed"),
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "destructive",
      });
    } finally {
      setExporting(false);
    }
  };

  const stockRows = kind === "stock" ? (rows as StockRow[]) : [];
  const salesRows = kind === "sales" ? (rows as SalesRow[]) : [];

  return (
    <Card>
      <CardHeader className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>{t("retail.retailVariantReports.variantReports")}</CardTitle>
          <div className="flex gap-1 rounded-md bg-muted p-1">
            {(["stock", "sales"] as const).map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setKind(value)}
                className={cn(
                  "rounded-sm px-3 py-1 text-sm",
                  kind === value ? "bg-background shadow-sm" : "text-muted-foreground"
                )}
              >
                {value === "stock" ? "Stock by variant" : "Sales by variant"}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-8">
          <SearchField
            wrapperClassName="col-span-2"
            placeholder={t("retail.retailVariantReports.styleBrandBarcodeOrSku")}
            value={search}
            onValueChange={setSearch}
          />
          <FilterSelect
            label={t("retail.retailVariantReports.brand")}
            allLabel="All brands"
            value={brandId}
            onChange={setBrandId}
            options={brands.map((brand) => ({ value: String(brand.id), label: brand.name }))}
          />
          <FilterSelect
            label={t("retail.retailVariantReports.color")}
            allLabel="All colors"
            value={color}
            onChange={setColor}
            options={(facets?.colors ?? []).map((value) => ({ value, label: value }))}
          />
          <FilterSelect
            label={t("retail.retailVariantReports.size")}
            allLabel="All sizes"
            value={size}
            onChange={setSize}
            options={(facets?.sizes ?? []).map((value) => ({ value, label: value }))}
          />
          <FilterSelect
            label={t("retail.retailVariantReports.location")}
            disabled={!!assignedLocation}
            allLabel="All locations"
            value={locationId}
            onChange={setLocationId}
            options={locations
              .filter((location) => location.id > 0 && location.active !== false)
              .map((location) => ({ value: String(location.id), label: location.name }))}
          />
          {kind === "stock" ? (
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger className={selectClass} aria-label={t("retail.retailVariantReports.stockStatus")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STATUS_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <>
              <Input
                type="date"
                aria-label={t("retail.retailVariantReports.from")}
                value={from}
                onChange={(event) => setFrom(event.target.value)}
              />
              <Input
                type="date"
                aria-label={t("retail.retailVariantReports.to")}
                value={to}
                onChange={(event) => setTo(event.target.value)}
              />
            </>
          )}
          <ExportButton kind="csv" busy={exporting} onClick={exportCsv} />
        </div>
      </CardHeader>
      <VariantReportRows kind={kind} isLoading={isLoading} stockRows={stockRows} salesRows={salesRows} />
    </Card>
  );
}

function VariantReportRows({
  kind,
  isLoading,
  stockRows,
  salesRows,
}: {
  kind: ReportKind;
  isLoading: boolean;
  stockRows: StockRow[];
  salesRows: SalesRow[];
}) {
  const { t } = useModuleTranslation(retailCatalog);

  return (
    <CardContent>
      {isLoading ? (
        <p className="text-sm text-muted-foreground">{t("retail.retailVariantReports.loadingReport")}</p>
      ) : !stockRows.length && !salesRows.length ? (
        <p className="text-sm text-muted-foreground">{t("retail.retailVariantReports.noRowsForTheseFilters")}</p>
      ) : kind === "stock" ? (
        <StockReportTable stockRows={stockRows} />
      ) : (
        <DataTable
          data-testid="sales-report"
          minimumWidth="900px"
          columns={[
            { id: "brand", header: "Brand", value: (row) => row.brand },
            { id: "style", header: "Style", value: (row) => row.style },
            { id: "color", header: "Color", value: (row) => row.color },
            { id: "size", header: "Size", value: (row) => row.size },
            { id: "barcode", header: "Barcode", className: "font-mono text-xs", value: (row) => row.barcode },
            { id: "sold", header: "Sold", numeric: true, value: (row) => row.soldQuantity },
            { id: "returned", header: "Returned", numeric: true, value: (row) => row.returnedQuantity },
            { id: "net", header: "Net", numeric: true, className: "font-semibold", value: (row) => row.netQuantity },
            { id: "revenue", header: "Net revenue", numeric: true, cell: (row) => money(row.netRevenue) },
            { id: "profit", header: "Profit", numeric: true, cell: (row) => money(row.profit) },
          ]}
          rows={salesRows}
          rowKey={(row) => row.variantId}
        />
      )}
    </CardContent>
  );
}

function StockReportTable({ stockRows }: { stockRows: StockRow[] }) {
  return (
    <DataTable
      data-testid="stock-report"
      minimumWidth="900px"
      columns={[
        { id: "brand", header: "Brand", value: (row) => row.brand },
        { id: "style", header: "Style", value: (row) => row.style },
        { id: "color", header: "Color", value: (row) => row.color },
        { id: "size", header: "Size", value: (row) => row.size },
        { id: "barcode", header: "Barcode", className: "font-mono text-xs", value: (row) => row.barcode },
        { id: "sku", header: "SKU", className: "text-xs", value: (row) => row.sku },
        {
          id: "quantity",
          header: "Quantity",
          numeric: true,
          className: (row) =>
            cn(
              "font-semibold",
              row.quantity <= 0 && "text-destructive",
              row.quantity > 0 && row.quantity <= row.lowStockThreshold && "text-warning-soft-foreground"
            ),
          value: (row) => row.quantity,
        },
        {
          id: "locations",
          header: "Locations",
          className: "text-xs text-muted-foreground",
          value: (row) => row.locations,
        },
        { id: "value", header: "Stock value", numeric: true, cell: (row) => money(row.stockValue) },
        {
          id: "lastSale",
          header: "Last sale",
          className: "text-xs",
          cell: (row) => (row.lastSaleAt ? new Date(row.lastSaleAt).toLocaleDateString() : "—"),
        },
      ]}
      rows={stockRows}
      rowKey={(row) => row.variantId}
    />
  );
}
