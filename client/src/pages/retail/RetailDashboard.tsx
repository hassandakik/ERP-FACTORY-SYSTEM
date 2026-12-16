import { useDisplayUsdNumberFormatter } from "@/hooks/use-display-usd-formatter";
import { useUsdReportProjection } from "@/hooks/use-usd-report-projection";
import { RetailSackProfitabilityLink } from "./RetailSackProfitabilityLink";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import {
  AlertTriangle,
  BarChart3,
  Boxes,
  DollarSign,
  PackageCheck,
  PackageX,
  RefreshCw,
  ShieldCheck,
  ShoppingCart,
  TrendingUp,
} from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useCompany } from "@/contexts/CompanyContext";
import { RetailNav } from "./RetailNav";
import { RetailVariantReports } from "./RetailVariantReports";
import { RetailFinancialPanel } from "./RetailFinancialPanel";
import {
  RankingTable,
  SummaryCard,
  getJson,
  isoDateInput,
  quantity,
  type RetailAudit,
  type RetailDashboardData,
} from "./RetailDashboardRankingTable";
import { brandLabel, locationLabel, productLabel, rankingSheet, sizeLabel, stockSheet } from "./retailDashboardExport";
import { StockTable, type Location } from "./RetailDashboardStockTable";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";
import { voidAsync } from "@/lib/voidAsync";

export default function RetailDashboard() {
  const projection = useUsdReportProjection();
  const { t } = useModuleTranslation(retailCatalog);

  const { selectedCompany } = useCompany();
  const [, navigate] = useLocation();
  const now = useMemo(() => new Date(), []);
  const thirtyDaysAgo = useMemo(() => new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000), [now]);
  const [from, setFrom] = useState(isoDateInput(thirtyDaysAgo));
  const [to, setTo] = useState(isoDateInput(now));
  const [chosenLocationId, setLocationId] = useState("");
  const assignedLocation = selectedCompany?.assignedLocationId;
  const locationId = assignedLocation ? String(assignedLocation) : chosenLocationId;
  const companyKey = selectedCompany?.id ?? 0;
  const retailEnabled = selectedCompany?.companyType === "retail";

  const reportUrl = useMemo(() => {
    const params = new URLSearchParams({
      from: new Date(`${from}T00:00:00`).toISOString(),
      to: new Date(`${to}T23:59:59.999`).toISOString(),
      slowMovingDays: "60",
      limit: "10",
    });
    if (locationId) params.set("locationId", locationId);
    return `/api/retail/reporting/dashboard?${params.toString()}`;
  }, [from, to, locationId]);

  const { data: locations = [] } = useQuery<Location[]>({
    queryKey: ["retail-locations", companyKey],
    queryFn: () => getJson(API.locations.list.path),
    enabled: retailEnabled,
  });
  const { data, isLoading, isFetching, refetch, error } = useQuery<RetailDashboardData>({
    queryKey: ["retail-dashboard", companyKey, reportUrl],
    queryFn: () => getJson(reportUrl),
    enabled: retailEnabled,
    staleTime: 30_000,
  });
  const { data: audit } = useQuery<RetailAudit>({
    queryKey: ["retail-audit", companyKey],
    queryFn: () => getJson("/api/retail/reporting/audit"),
    enabled: retailEnabled && !assignedLocation,
    staleTime: 60_000,
  });

  if (!retailEnabled) {
    return (
      <div className="p-6">
        <Card>
          <CardContent className="p-6">{t("retail.retailDashboard.retailReportingIsOnlyAvailableFor")}</CardContent>
        </Card>
      </div>
    );
  }

  const summary = data?.summary;

  return (
    <div className="mx-auto max-w-[1700px] space-y-5 p-4 md:p-6">
      <RetailNav />
      <PageHeader
        title={t("retail.retailDashboard.retailDashboard")}
        icon={<BarChart3 className="h-6 w-6" />}
        subtitle="Sales, margin, inventory health, and variant-level reconciliation from the retail movement ledger."
      >
        <RetailSackProfitabilityLink companyId={companyKey} basePath="/retail/reports" />
        <Button variant="outline" onClick={() => navigate("/retail/inventory")}>
          <Boxes className="me-2 h-4 w-4" />
          {t("retail.retailDashboard.inventory")}
        </Button>
        <Button variant="outline" disabled={isFetching} onClick={voidAsync(() => refetch())}>
          <RefreshCw className={`me-2 h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
          {t("retail.retailDashboard.refresh")}
        </Button>
        {data && (
          <RowsExportMenu
            title={t("retail.retailDashboard.retailDashboard")}
            period={{ from, to }}
            size="default"
            sheetName="Best-selling products"
            rows={data.bestSellingProducts}
            columns={
              rankingSheet("Best-selling products", data.bestSellingProducts, productLabel, true, projection).columns
            }
            extraSheets={[
              rankingSheet("Best-selling brands", data.bestSellingBrands, brandLabel, true, projection),
              rankingSheet("Best-selling sizes", data.bestSellingSizes, sizeLabel, false, projection),
              rankingSheet("Sales by location", data.salesByLocation, locationLabel, true, projection),
              stockSheet("Low-stock items", data.lowStock, "low"),
              stockSheet("Out-of-stock products", data.outOfStock, "out"),
              stockSheet("Slow-moving inventory", data.slowMoving, "slow"),
            ]}
            currencyCode={projection.currencyCode}
            resource="retail.pos"
            data-testid="button-export-retail-dashboard"
          />
        )}
      </PageHeader>

      <Card>
        <CardContent className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="space-y-1 text-xs font-medium text-muted-foreground">
            {t("retail.retailDashboard.from")}
            <input
              type="date"
              value={from}
              onChange={(event) => setFrom(event.target.value)}
              className="h-10 w-full rounded-md border bg-background px-3 text-sm text-foreground"
            />
          </label>
          <label className="space-y-1 text-xs font-medium text-muted-foreground">
            {t("retail.retailDashboard.to")}
            <input
              type="date"
              value={to}
              onChange={(event) => setTo(event.target.value)}
              className="h-10 w-full rounded-md border bg-background px-3 text-sm text-foreground"
            />
          </label>
          <label className="space-y-1 text-xs font-medium text-muted-foreground sm:col-span-2">
            {t("retail.retailDashboard.location")}
            <Select
              disabled={!!assignedLocation}
              value={locationId || "__all__"}
              onValueChange={(v) => setLocationId(v === "__all__" ? "" : v)}
            >
              <SelectTrigger
                className="h-10 w-full text-sm text-foreground"
                aria-label={t("retail.retailDashboard.location")}
              >
                <SelectValue placeholder={t("retail.retailDashboard.allLocations")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">{t("retail.retailDashboard.allLocations")}</SelectItem>
                {locations
                  .filter((location) => location.active !== false)
                  .map((location) => (
                    <SelectItem key={location.id} value={String(location.id)}>
                      {location.name}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </label>
        </CardContent>
      </Card>

      {!assignedLocation && audit && <DashboardAuditNotice audit={audit} />}
      {error ? (
        <Card>
          <CardContent className="p-6 text-sm text-destructive">
            {error instanceof Error ? error.message : "Could not load retail reporting."}
          </CardContent>
        </Card>
      ) : null}

      <RetailDashboardSummary summary={summary} />

      {isLoading ? (
        <div className="py-12 text-center text-sm text-muted-foreground">
          {t("retail.retailDashboard.loadingRetailReporting")}
        </div>
      ) : null}

      {data ? (
        <>
          <div className="grid gap-4 xl:grid-cols-2">
            <RankingTable
              title={t("retail.retailDashboard.bestSellingProducts")}
              rows={data.bestSellingProducts}
              label={productLabel}
              showProfit
            />
            <RankingTable
              title={t("retail.retailDashboard.bestSellingBrands")}
              rows={data.bestSellingBrands}
              label={brandLabel}
              showProfit
            />
            <RankingTable
              title={t("retail.retailDashboard.bestSellingSizes")}
              rows={data.bestSellingSizes}
              label={sizeLabel}
            />
            <RankingTable
              title={t("retail.retailDashboard.salesByLocation")}
              rows={data.salesByLocation}
              label={locationLabel}
              showProfit
            />
          </div>

          <div className="grid gap-4 xl:grid-cols-3">
            <StockTable title={t("retail.retailDashboard.lowStockItems")} rows={data.lowStock} mode="low" />
            <StockTable title={t("retail.retailDashboard.outOfStockProducts")} rows={data.outOfStock} mode="out" />
            <StockTable title={t("retail.retailDashboard.slowMovingInventory")} rows={data.slowMoving} mode="slow" />
          </div>
        </>
      ) : null}

      <RetailVariantReports companyKey={companyKey} assignedLocation={assignedLocation} />
      <RetailFinancialPanel companyKey={companyKey} />
    </div>
  );
}

function DashboardAuditNotice({ audit }: { audit: RetailAudit }) {
  const { tNode } = useModuleTranslation(retailCatalog);

  return (
    <div
      className={`flex flex-col gap-2 rounded-lg border p-4 sm:flex-row sm:items-center sm:justify-between ${
        audit.ready ? "bg-muted/20" : "border-destructive/40 bg-destructive/5"
      }`}
    >
      <div className="flex items-start gap-3">
        {audit.ready ? (
          <ShieldCheck className="mt-0.5 h-5 w-5" />
        ) : (
          <AlertTriangle className="mt-0.5 h-5 w-5 text-destructive" />
        )}
        <div>
          <p className="font-medium">
            {audit.ready ? "Retail reconciliation is clean" : "Retail reconciliation needs attention"}
          </p>
          <p className="text-sm text-muted-foreground">
            {tNode("retail.retailDashboard.blockingError", { errors: audit.errors })}
            {audit.errors === 1 ? "" : "s"} {tNode("retail.retailDashboard.warning", { warnings: audit.warnings })}
            {audit.warnings === 1 ? "" : "s"}
          </p>
        </div>
      </div>
      {!audit.ready ? (
        <div className="text-sm text-muted-foreground">
          {audit.issues
            .slice(0, 2)
            .map((issue) => issue.message)
            .join(" · ")}
        </div>
      ) : null}
    </div>
  );
}

function RetailDashboardSummary({ summary }: { summary?: RetailDashboardData["summary"] }) {
  const formatDisplayUsd = useDisplayUsdNumberFormatter();
  const { t } = useModuleTranslation(retailCatalog);
  return (
    <>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <SummaryCard
          title={t("retail.retailDashboard.revenue")}
          value={formatDisplayUsd(summary?.revenue ?? 0, 2)}
          subtitle="Net of returns and cancellations"
          icon={<DollarSign className="h-5 w-5" />}
        />
        <SummaryCard
          title="COGS"
          value={formatDisplayUsd(summary?.cogs ?? 0, 2)}
          subtitle="Sale-time cost snapshots"
          icon={<ShoppingCart className="h-5 w-5" />}
        />
        <SummaryCard
          title={t("retail.retailDashboard.grossProfit")}
          value={formatDisplayUsd(summary?.gross_profit ?? 0, 2)}
          subtitle="Revenue minus COGS"
          icon={<TrendingUp className="h-5 w-5" />}
        />
        <SummaryCard
          title={t("retail.retailDashboard.inventoryValue")}
          value={formatDisplayUsd(summary?.inventory_value ?? 0, 2)}
          subtitle={`${quantity(summary?.inventory_quantity)} units on hand`}
          icon={<PackageCheck className="h-5 w-5" />}
        />
      </div>

      <RetailInventorySummary summary={summary} />
    </>
  );
}

function RetailInventorySummary({ summary }: { summary?: RetailDashboardData["summary"] }) {
  const { t } = useModuleTranslation(retailCatalog);
  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      <SummaryCard
        title={t("retail.retailDashboard.products")}
        value={quantity(summary?.product_count)}
        subtitle={`${quantity(summary?.variant_count)} variants`}
        icon={<Boxes className="h-5 w-5" />}
      />
      <SummaryCard
        title={t("retail.retailDashboard.unitsSold")}
        value={quantity(summary?.units_sold)}
        subtitle="Net units in selected period"
        icon={<ShoppingCart className="h-5 w-5" />}
      />
      <SummaryCard
        title={t("retail.retailDashboard.lowStock")}
        value={quantity(summary?.low_stock_count)}
        subtitle="Variant/location rows at threshold"
        icon={<AlertTriangle className="h-5 w-5" />}
      />
      <SummaryCard
        title={t("retail.retailDashboard.outOfStock")}
        value={quantity(summary?.out_of_stock_count)}
        subtitle="Active variants with no stock"
        icon={<PackageX className="h-5 w-5" />}
      />
    </div>
  );
}
