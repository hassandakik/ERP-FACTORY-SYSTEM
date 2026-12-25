import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState } from "@/components/ui/page-state";
import { ReportPeriodFilter } from "@/components/ui/report-period-filter";
import { ChevronRight } from "lucide-react";
import { formatNumber } from "@/lib/formatNumber";
import { activationProps } from "@/lib/keyboardActivation";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import type { AnalyticsLegacyState } from "../useAnalyticsLegacy";
import type { LocationSales } from "../types";
import { formatLocationSalesTotal } from "../locationSalesDisplay";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { analyticsCatalog } from "@/i18n/catalog/analytics";

type LocationListProps = Pick<AnalyticsLegacyState, "salesData" | "setSelectedLocationForDetails">;

const byName = (rows: LocationSales[]) =>
  [...rows].sort((a, b) => (a.locationName ?? "").localeCompare(b.locationName ?? ""));

/** ERP Sales Analytics: totals of each location for the chosen period. */
export function SalesByLocationCard({ analytics }: { analytics: AnalyticsLegacyState }) {
  const { t } = useModuleTranslation(analyticsCatalog);
  const { rangeEnd, rangeStart, salesData, salesFailed, salesLoading, selectedPeriod } = analytics;
  const { refetchSales, setRangeEnd, setRangeStart, setSelectedPeriod } = analytics;
  return (
    <Card className="p-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <h3 className="text-lg font-medium">{t("analytics.salesLocation")}</h3>
        <div className="flex flex-wrap items-center gap-2">
          {selectedPeriod === "range" && (
            <ReportPeriodFilter
              primary={false}
              value={{ fromDate: rangeStart, toDate: rangeEnd, preset: "custom" }}
              onChange={(v) => {
                setRangeStart(v.fromDate);
                setRangeEnd(v.toDate);
              }}
              data-testid="sales-location-range-filter"
            />
          )}
          <Select value={selectedPeriod} onValueChange={setSelectedPeriod}>
            <SelectTrigger
              className="w-full sm:w-[180px]"
              data-testid="select-sales-period"
              aria-label={t("analytics.period")}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("analytics.allTimeLabel")}</SelectItem>
              <SelectItem value="today">{t("analytics.today")}</SelectItem>
              <SelectItem value="month">{t("analytics.month")}</SelectItem>
              <SelectItem value="year">{t("analytics.year")}</SelectItem>
              <SelectItem value="range">{t("analytics.customRange")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {salesLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-14 w-full" />
          ))}
        </div>
      ) : salesFailed ? (
        <ErrorState onAction={() => void refetchSales()} actionLabel="Try again" />
      ) : salesData.length === 0 ? (
        <EmptyState title={t("analytics.noSalesDataAvailable")} />
      ) : (
        <>
          <LocationTable {...analytics} />
          <LocationCards {...analytics} />
        </>
      )}
    </Card>
  );
}

function LocationTable({ salesData, setSelectedLocationForDetails }: LocationListProps) {
  const { t } = useModuleTranslation(analyticsCatalog);
  const currency = useCurrencyContext();
  return (
    <div className="hidden md:block">
      <Table mobileLayout="cards" data-mobile-card-density="compact">
        <TableHeader className="sticky top-0 z-30 bg-background">
          <TableRow>
            <TableHead>{t("analytics.location")}</TableHead>
            <TableHead className="text-end">{t("analytics.balesSold")}</TableHead>
            <TableHead className="text-end">{t("analytics.totalSales")}</TableHead>
            <TableHead className="text-end">{t("analytics.transactions")}</TableHead>
            <TableHead className="text-end">{t("analytics.actions")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {byName(salesData).map((location) => (
            <TableRow key={location.locationId}>
              <TableCell className="font-medium">{location.locationName}</TableCell>
              <TableCell className="text-end font-mono">{formatNumber(location.totalQuantity ?? 0)}</TableCell>
              <TableCell className="text-end font-mono">{formatLocationSalesTotal([location], currency)}</TableCell>
              <TableCell className="text-end">{location.totalTransactions}</TableCell>
              <TableCell className="text-end">
                <Button size="sm" variant="outline" onClick={() => setSelectedLocationForDetails(location.locationId)}>
                  {t("analytics.viewDetails")}
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
        <TableBody className="font-semibold border-t-2 bg-muted/40">
          <TableRow>
            <TableCell>{t("analytics.totalLabel")}</TableCell>
            <TableCell className="text-end font-mono">
              {formatNumber(salesData.reduce((s, l) => s + (l.totalQuantity ?? 0), 0))}
            </TableCell>
            <TableCell className="text-end font-mono">{formatLocationSalesTotal(salesData, currency)}</TableCell>
            <TableCell className="text-end">{salesData.reduce((s, l) => s + l.totalTransactions, 0)}</TableCell>
            <TableCell />
          </TableRow>
        </TableBody>
      </Table>
    </div>
  );
}

function LocationCards({ salesData, setSelectedLocationForDetails }: LocationListProps) {
  const { tNode } = useModuleTranslation(analyticsCatalog);
  const currency = useCurrencyContext();
  return (
    <div className="md:hidden space-y-3">
      {byName(salesData).map((location) => (
        <Card
          key={location.locationId}
          className="hover-elevate cursor-pointer"
          {...activationProps(() => setSelectedLocationForDetails(location.locationId))}
        >
          <CardContent className="p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium">{location.locationName}</span>
              <ChevronRight className="h-4 w-4 text-muted-foreground rtl:-scale-x-100" />
            </div>
            <div className="grid grid-cols-3 [&>*]:min-w-0 [&>*]:wrap-anywhere mt-2 text-sm gap-2">
              <span className="text-muted-foreground">
                {tNode("analytics.bales", {
                  totalQuantity: (
                    <span className="font-mono text-foreground">{formatNumber(location.totalQuantity ?? 0)}</span>
                  ),
                })}
              </span>
              <span className="text-muted-foreground">
                {tNode("analytics.sales", {
                  value: (
                    <span className="font-mono text-foreground">{formatLocationSalesTotal([location], currency)}</span>
                  ),
                })}
              </span>
              <span className="text-muted-foreground text-end">
                {tNode("analytics.txns", {
                  totalTransactions: <span className="text-foreground">{location.totalTransactions}</span>,
                })}
              </span>
            </div>
          </CardContent>
        </Card>
      ))}
      {/* Mobile totals card */}
      <LocationSalesMobileTotals salesData={salesData} />
    </div>
  );
}

function LocationSalesMobileTotals({ salesData }: Pick<LocationListProps, "salesData">) {
  const { t, tNode } = useModuleTranslation(analyticsCatalog);
  const currency = useCurrencyContext();
  return (
    <Card className="bg-muted/40">
      <CardContent className="p-4">
        <div className="font-semibold mb-2">{t("analytics.totalLabel")}</div>
        <div className="grid grid-cols-3 [&>*]:min-w-0 [&>*]:wrap-anywhere text-sm gap-2">
          <span className="text-muted-foreground">
            {tNode("analytics.balesLabel", {
              reduce: (
                <span className="font-mono text-foreground font-semibold">
                  {formatNumber(salesData.reduce((s, l) => s + (l.totalQuantity ?? 0), 0))}
                </span>
              ),
            })}
          </span>
          <span className="text-muted-foreground">
            {tNode("analytics.salesLabel", {
              salesData: (
                <span className="font-mono text-foreground font-semibold">
                  {formatLocationSalesTotal(salesData, currency)}
                </span>
              ),
            })}
          </span>
          <span className="text-muted-foreground text-end">
            {tNode("analytics.txnsLabel", {
              reduce: (
                <span className="text-foreground font-semibold">
                  {salesData.reduce((s, l) => s + l.totalTransactions, 0)}
                </span>
              ),
            })}
          </span>
        </div>
      </CardContent>
    </Card>
  );
}
