// Extracted from ./StockItemDetail.tsx to keep that module under the source-size cap.
import { defined } from "@shared/defined";
import { fetchStockItemDetails } from "./stockItemDetailRequests";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation, useRoute, useSearch } from "wouter";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { useOptionalCompany } from "@/contexts/CompanyContext";
import { useEscapeBack } from "@/hooks/use-escape-back";
import { voucherEditPath } from "@/pages/daybook/voucherEditRoute";
import type { DatePreset, StockItem, Sale, StockItemDetails } from "./useStockItemDetailStateTypes";
import { toIsoLocalDate } from "@/lib/format/dates";
import { API } from "@/lib/api/endpoints";
import { MapPin } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import { locationColumns } from "./stockItemDetailColumnHeaders";
import { FilteredNote, MobileFilters, NoMatches } from "./stock-ledger/columnFilterParts";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockItemsCatalog, stockItemsText } from "@/i18n/catalog/stock-items";

export type { DatePreset, Sale, InventoryLocation } from "./useStockItemDetailStateTypes";

/** The same day in an earlier month, or that month's last day when it is shorter (31 March → 28 February). */
function monthsBefore(date: Date, months: number): Date {
  const lastDay = new Date(date.getFullYear(), date.getMonth() - months + 1, 0);
  return date.getDate() < lastDay.getDate()
    ? new Date(date.getFullYear(), date.getMonth() - months, date.getDate())
    : lastDay;
}

function getPresetDates(preset: DatePreset): { from: string; to: string } {
  const now = new Date();
  const today = toIsoLocalDate(now);
  switch (preset) {
    case "all":
      return { from: "", to: "" };
    case "today":
      return { from: today, to: today };
    case "yesterday": {
      const d = new Date(now);
      d.setDate(d.getDate() - 1);
      return { from: toIsoLocalDate(d), to: toIsoLocalDate(d) };
    }
    case "this-month":
      return {
        from: toIsoLocalDate(new Date(now.getFullYear(), now.getMonth(), 1)),
        to: toIsoLocalDate(new Date(now.getFullYear(), now.getMonth() + 1, 0)),
      };
    case "last-1-month":
      return { from: toIsoLocalDate(monthsBefore(now, 1)), to: today };
    case "last-6-months":
      return { from: toIsoLocalDate(monthsBefore(now, 6)), to: today };
    case "this-year":
      return { from: toIsoLocalDate(new Date(now.getFullYear(), 0, 1)), to: today };
    default:
      return { from: "", to: "" };
  }
}

export const PRESET_LABELS: Record<DatePreset, string> = {
  get all() {
    return stockItemsText("stock-items.allTime");
  },
  get today() {
    return stockItemsText("stock-items.today");
  },
  get yesterday() {
    return stockItemsText("stock-items.yesterday");
  },
  get "this-month"() {
    return stockItemsText("stock-items.thisMonth");
  },
  get "last-1-month"() {
    return stockItemsText("stock-items.last1Month");
  },
  get "last-6-months"() {
    return stockItemsText("stock-items.last6Months");
  },
  get "this-year"() {
    return stockItemsText("stock-items.thisYear");
  },
  get custom() {
    return stockItemsText("stock-items.customRange");
  },
};

export const formatSmartNumber = (value: string | number) => {
  const num = typeof value === "string" ? parseFloat(value) : value;
  if (Number.isNaN(num)) return "0";
  return num % 1 === 0 ? num.toString() : value.toString();
};

export function useStockItemDetailState() {
  const company = useOptionalCompany()?.selectedCompany;
  const { formatDisplayDate } = useDateFormat();
  const { formatAmount } = useCurrencyContext();
  const [, erpParams] = useRoute("/stock-query/:id");
  const [, propertiesParams] = useRoute("/properties/stock-query/:id");
  const isProperties = propertiesParams != null;
  const params = propertiesParams ?? erpParams;
  const [, navigate] = useLocation();
  const itemId = params?.id ? parseInt(params.id) : null;

  const [preset, setPreset] = useState<DatePreset>("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [selectedLocation, setSelectedLocation] = useState("all");

  const applyPreset = (next: DatePreset) => {
    setPreset(next);
    if (next !== "custom") {
      const dates = getPresetDates(next);
      setFromDate(dates.from);
      setToDate(dates.to);
    }
  };

  const stockItemsQuery = useQuery<StockItem[]>({
    queryKey: [API.stockItems.light.path],
    staleTime: 10 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
    refetchOnReconnect: false,
  });
  const selectedItem = stockItemsQuery.data?.find((item) => item.id === itemId);

  const {
    data: itemDetails,
    isLoading: detailsLoading,
    isFetching: detailsFetching,
    error: detailsError,
    refetch: refetchDetails,
  } = useQuery<StockItemDetails | null>({
    queryKey: [API.stockItems.list.path, itemId, "details", fromDate, toDate, company?.id, company?.role],
    queryFn: () => fetchStockItemDetails(itemId, fromDate, toDate),
    enabled: !!itemId,
  });

  const locationOptions = useMemo(() => {
    const names = new Set<string>();
    itemDetails?.inventoryLocations.forEach((location) => names.add(location.locationName));
    itemDetails?.sales.forEach((sale) => {
      if (sale.locationName) names.add(sale.locationName);
    });
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [itemDetails]);

  const filteredSales = useMemo(() => {
    if (!itemDetails || selectedLocation === "all") return itemDetails?.sales ?? [];
    return itemDetails.sales.filter((sale) => sale.locationName === selectedLocation);
  }, [itemDetails, selectedLocation]);

  const filteredInventoryLocations = useMemo(() => {
    if (!itemDetails || selectedLocation === "all") return itemDetails?.inventoryLocations ?? [];
    return itemDetails.inventoryLocations.filter((location) => location.locationName === selectedLocation);
  }, [itemDetails, selectedLocation]);

  const search = useSearch();
  const from = new URLSearchParams(search).get("from");
  const handleBack = () => {
    if (isProperties) navigate(from === "daybook" ? "/properties/daybook" : "/properties/stock?tab=query");
    else if (from === "pos-daybook") navigate("/pos-daybook");
    else if (from === "daybook") navigate("/daybook");
    else navigate("/stock-query");
  };
  useEscapeBack(handleBack);

  const handleSaleClick = (sale: Sale) => {
    if (!sale.voucherId) return;
    if (sale.posStation != null && !isProperties)
      navigate(`/pos-daybook?date=${sale.saleDate.split(" ")[0]}&voucherId=${sale.voucherId}`);
    else
      navigate(
        defined(
          voucherEditPath(
            { id: sale.voucherId, voucherType: "Sales" },
            isProperties ? "/properties/vouchers" : "/vouchers"
          ),
          "sales voucher edit path"
        )
      );
  };
  return {
    applyPreset,
    detailsError,
    detailsFetching,
    detailsLoading,
    filteredInventoryLocations,
    filteredSales,
    formatAmount,
    formatDisplayDate,
    fromDate,
    handleBack,
    handleSaleClick,
    itemDetails,
    itemId,
    locationOptions,
    preset,
    refetchDetails,
    selectedItem,
    selectedLocation,
    setFromDate,
    setSelectedLocation,
    setToDate,
    stockItemsQuery,
    toDate,
  };
}

const sumOf = <Row,>(rows: readonly Row[], value: (row: Row) => string | null | undefined) =>
  rows.reduce((total, row) => total + (parseFloat(value(row) || "0") || 0), 0);

/** Current Inventory Locations: Location and Quantity rules; Avg Rate and Total Value are cost fields and stay unfilterable. */
export function StockItemDetailCardSection({
  filteredInventoryLocations,
  formatAmount,
  filterScope,
}: Pick<ReturnType<typeof useStockItemDetailState>, "filteredInventoryLocations" | "formatAmount"> & {
  filterScope: string;
}) {
  const { t, tNode } = useModuleTranslation(stockItemsCatalog);
  const locations = useLoadedTableColumnMenus(
    filteredInventoryLocations,
    locationColumns,
    filterScope,
    "stock-detail-locations"
  );
  const locationRows = locations.filteredRows;
  return (
    <Card className="lg:col-span-2 flex flex-col">
      <CurrentInventoryLocationsHeader />
      <CardContent className="flex-1 overflow-hidden max-sm:overflow-visible phone-land:overflow-visible">
        {filteredInventoryLocations.length ? (
          <>
            <MobileFilters testId="stock-detail-locations-mobile-filters">
              {locations.render("location", "mobile")}
              {locations.render("quantity", "mobile")}
            </MobileFilters>
            {locations.active && (
              <FilteredNote
                shown={locationRows.length}
                total={filteredInventoryLocations.length}
                clear={locations.clear}
                testId="stock-detail-locations-filtered"
              />
            )}
            <div className="h-64 overflow-y-auto max-sm:h-auto max-sm:overflow-visible phone-land:h-auto phone-land:overflow-visible">
              <Table mobileLayout="cards">
                <TableHeader className="sticky top-0 bg-background max-sm:[&_button]:hidden phone-land:[&_button]:hidden">
                  <TableRow>
                    <TableHead>
                      {tNode("stock-items.location3", { render: locations.render("location", "desktop", true) })}
                    </TableHead>
                    <TableHead className="text-end">
                      {tNode("stock-items.quantity2", { render: locations.render("quantity", "desktop", true) })}
                    </TableHead>
                    <TableHead className="text-end">{t("stock-items.avgRate")}</TableHead>
                    <TableHead className="text-end">{t("stock-items.totalValue")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {locationRows.length === 0 && <NoMatches colSpan={4} />}
                  {locationRows.map((location) => (
                    <TableRow key={location.locationId} data-testid="row-stock-detail-location">
                      <TableCell className="text-sm">{location.locationName}</TableCell>
                      <TableCell className="text-end font-mono text-sm">
                        {formatSmartNumber(location.quantity)}
                      </TableCell>
                      <TableCell className="text-end font-mono text-sm">
                        {formatAmount(parseFloat(location.averageRate))}
                      </TableCell>
                      <TableCell className="text-end font-mono text-sm">
                        {formatAmount(parseFloat(location.totalValue))}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
                <TableFooter>
                  {locations.active && (
                    <TableRow className="text-muted-foreground" data-testid="stock-detail-locations-shown-total">
                      <TableCell>{t("stock-items.shown")}</TableCell>
                      <TableCell className="text-end font-mono">
                        {formatSmartNumber(sumOf(locationRows, (row) => row.quantity))}
                      </TableCell>
                      <TableCell />
                      <TableCell className="text-end font-mono">
                        {formatAmount(sumOf(locationRows, (row) => row.totalValue))}
                      </TableCell>
                    </TableRow>
                  )}
                  <TableRow className="font-semibold">
                    <TableCell>{t("stock-items.total")}</TableCell>
                    <TableCell className="text-end font-mono">
                      {formatSmartNumber(sumOf(filteredInventoryLocations, (row) => row.quantity))}
                    </TableCell>
                    <TableCell />
                    <TableCell className="text-end font-mono">
                      {formatAmount(sumOf(filteredInventoryLocations, (row) => row.totalValue))}
                    </TableCell>
                  </TableRow>
                </TableFooter>
              </Table>
            </div>
          </>
        ) : (
          <div className="h-64 flex items-center justify-center text-muted-foreground">
            {t("stock-items.noInventoryAtThis")}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function CurrentInventoryLocationsHeader() {
  const { t } = useModuleTranslation(stockItemsCatalog);
  return (
    <CardHeader className="pb-3">
      <CardTitle className="text-base flex items-center gap-2">
        <MapPin className="h-4 w-4" />
        {t("stock-items.currentInventoryLocations")}
      </CardTitle>
    </CardHeader>
  );
}
