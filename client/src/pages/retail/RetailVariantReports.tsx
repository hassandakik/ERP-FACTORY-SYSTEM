import { BrowseRangeNavigation } from "@/components/ui/browse-date-navigation";
import { erpEndpoints } from "@/lib/api/erpEndpoints";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ExportButton } from "@/components/export/ReportExportMenu";
import { useToast } from "@/hooks/use-toast";
import { downloadFromUrl, exportFileName } from "@/lib/exportFile";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { SearchField } from "@/components/ui/search-field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useCompany } from "@/contexts/CompanyContext";
import { VariantReportRows } from "./RetailVariantReportTables";
import { cn } from "@/lib/utils";
import { getJson, type Brand, type Location, type RetailCatalogFacets } from "./retailInventoryTypes";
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
import { retailCatalog, retailText } from "@/i18n/catalog/retail";
import { voidAsync } from "@/lib/voidAsync";
import { getAppDate } from "@/lib/queryClientGetAppDate";

/** Brands, locations and catalog colors/sizes offered by the report toolbar. */
function useReportPickerOptions(companyKey: number) {
  const { data: brands = [] } = useQuery<Brand[]>({
    queryKey: ["retail-brands", companyKey],
    queryFn: () => getJson(erpEndpoints.brands),
  });
  const { data: locations = [] } = useQuery<Location[]>({
    queryKey: ["retail-locations", companyKey],
    queryFn: () => getJson(API.locations.list.path),
  });
  const { data: facets } = useQuery<RetailCatalogFacets>({
    queryKey: ["retail-catalog-facets", companyKey],
    queryFn: () => getJson(erpEndpoints.catalogFacets),
    staleTime: 60_000,
  });
  return { brands, locations, facets };
}

/**
 * Column rules belong to one report scope: changing the toolbar (or the report
 * kind) starts again with no rules. `queryUrl` carries the browser zone so
 * Last sale rules and facets compare local calendar days.
 */
function useReportHeaderState(scope: string, endpoint: string, reportQuery: string) {
  const [stored, setStored] = useState({ scope, query: "" });
  const query = stored.scope === scope ? stored.query : "";
  const params = new URLSearchParams(reportQuery);
  params.set("timeZone", Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
  if (query) params.set("headerFilters", query);
  return {
    query,
    setQuery: (next: string) => setStored({ scope, query: next }),
    queryUrl: `${endpoint}?${params}`,
  };
}

/** Exact-variant stock and sales reports by brand, style, color, size, barcode, SKU and location. */
export function RetailVariantReports({
  companyKey,
  assignedLocation,
}: {
  companyKey: number;
  assignedLocation?: number | null;
}) {
  const { t } = useModuleTranslation(retailCatalog);
  const { selectedCompany } = useCompany();
  const role = selectedCompany?.role ?? null;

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
  const [to, setTo] = useState(getAppDate);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(search.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const { brands, locations, facets } = useReportPickerOptions(companyKey);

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

  const endpoint = kind === "stock" ? API.retailReporting.stock.path : API.retailReporting.variantSales.path;
  const reportScope = JSON.stringify([companyKey, role, assignedLocation ?? null, kind, query]);
  const headerState = useReportHeaderState(reportScope, endpoint, query);
  const {
    data: rows = [],
    isLoading,
    isError,
    isPlaceholderData,
  } = useQuery<Array<StockRow | SalesRow>>({
    queryKey: ["retail-variant-report", companyKey, kind, query, role, assignedLocation ?? null, headerState.query],
    queryFn: ({ signal }) => getJson(headerState.query ? headerState.queryUrl : `${endpoint}?${query}`, signal),
    placeholderData: () => undefined,
  });

  const exportCsv = loadExportCsv({ setExporting, endpoint, query, kind, from, to, toast, t });

  const currentRows = isError || isPlaceholderData ? [] : rows;
  const stockRows = kind === "stock" ? (currentRows as StockRow[]) : [];
  const salesRows = kind === "sales" ? (currentRows as SalesRow[]) : [];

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
                {value === "stock" ? t("retail.stockByVariant") : t("retail.salesByVariant")}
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
            allLabel={t("retail.allBrands")}
            value={brandId}
            onChange={setBrandId}
            options={brands.map((brand) => ({ value: String(brand.id), label: brand.name }))}
          />
          <FilterSelect
            label={t("retail.retailVariantReports.color")}
            allLabel={t("retail.allColors")}
            value={color}
            onChange={setColor}
            options={(facets?.colors ?? []).map((value) => ({ value, label: value }))}
          />
          <FilterSelect
            label={t("retail.retailVariantReports.size")}
            allLabel={t("retail.allSizes")}
            value={size}
            onChange={setSize}
            options={(facets?.sizes ?? []).map((value) => ({ value, label: value }))}
          />
          <FilterSelect
            label={t("retail.retailVariantReports.location")}
            disabled={!!assignedLocation}
            allLabel={t("retail.allLocations")}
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
              {renderSelectContent()}
            </Select>
          ) : (
            <>
              <BrowseRangeNavigation
                from={from}
                to={to}
                onChange={(from, to) => {
                  setFrom(from);
                  setTo(to);
                }}
                scopeKey="retail-variant-report"
                className="col-span-2"
              >
                <div className="grid min-w-0 grid-cols-1 items-end gap-2 sm:grid-cols-2">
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
                </div>
              </BrowseRangeNavigation>
            </>
          )}
          <ExportButton kind="csv" busy={exporting} onClick={voidAsync(exportCsv)} />
        </div>
      </CardHeader>
      <VariantReportRows
        key={reportScope}
        headerState={headerState}
        kind={kind}
        isLoading={isLoading || isPlaceholderData}
        isError={isError}
        stockRows={stockRows}
        salesRows={salesRows}
      />
    </Card>
  );
}

function loadExportCsv({
  setExporting,
  endpoint,
  query,
  kind,
  from,
  to,
  toast,
  t,
}: {
  setExporting: React.Dispatch<React.SetStateAction<boolean>>;
  endpoint: "/api/retail/reporting/stock" | "/api/retail/reporting/variant-sales";
  query: string;
  kind: ReportKind;
  from: string;
  to: string;
  toast: ReturnType<typeof useToast>["toast"];
  t: ReturnType<
    typeof useModuleTranslation<
      typeof retailCatalog extends import("@/i18n/moduleCatalog").ModuleCatalog<infer K extends string> ? K : never
    >
  >["t"];
}) {
  return async () => {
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
        description: error instanceof Error ? error.message : retailText("retail.pleaseTryAgain"),
        variant: "destructive",
      });
    } finally {
      setExporting(false);
    }
  };
}

function renderSelectContent() {
  return (
    <SelectContent>
      {STATUS_OPTIONS.map((option) => (
        <SelectItem key={option.value} value={option.value}>
          {option.label}
        </SelectItem>
      ))}
    </SelectContent>
  );
}
