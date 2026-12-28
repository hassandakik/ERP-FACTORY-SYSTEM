import { formatNumber, formatQuantity } from "@/lib/format";
/**
 * Full Factory Container Report (incoming, received and offloaded).
 *
 * The factory sales report only covers sold containers. This report reads the
 * existing company-scoped factory container inventory endpoint, so unsold
 * incoming containers also appear and no ERP containers are mixed in.
 */
import { SearchField } from "@/components/ui/search-field";
import { Container as ContainerIcon, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ReportPeriodFilter } from "@/components/ui/report-period-filter";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { factoryReportStatus } from "./factoryContainerReportStatus";
import { useFactoryAllContainersReportState, number, goodsAmount } from "./useFactoryAllContainersReportState";
import { useCardLayout } from "@/hooks/use-card-layout";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { analyticsCatalog } from "@/i18n/catalog/analytics";

function formatGoods(amount: number, currency: string): string {
  return `${currency} ${formatNumber(amount)}`;
}

/** Count, weight and per-currency goods value of the visible containers. */
function ContainerReportTotals({
  count,
  totals,
}: {
  count: number;
  totals: ReturnType<typeof useFactoryAllContainersReportState>["totals"];
}) {
  const { t, tNode } = useModuleTranslation(analyticsCatalog);
  return (
    <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3">
      <div className="rounded-md border p-3">
        <p className="text-xs text-muted-foreground">{t("analytics.containersLabel")}</p>
        <p className="text-xl font-semibold">{count.toLocaleString()}</p>
      </div>
      <div className="rounded-md border p-3">
        <p className="text-xs text-muted-foreground">{t("analytics.totalWeight")}</p>
        <p className="text-xl font-semibold tabular-nums">
          {tNode("analytics.kgLabel", { weight: formatQuantity(totals.weight) })}
        </p>
      </div>
      <div className="col-span-2 rounded-md border p-3 md:col-span-1">
        <p className="text-xs text-muted-foreground">{t("analytics.goodsValueCurrency")}</p>
        {totals.currencies.length ? (
          totals.currencies.map(([ccy, value]) => (
            <p key={ccy} className="text-sm font-semibold tabular-nums">
              {formatGoods(value, ccy)}
            </p>
          ))
        ) : (
          <p className="text-sm text-muted-foreground">—</p>
        )}
      </div>
    </div>
  );
}

export function FactoryAllContainersReport() {
  const { t, tNode } = useModuleTranslation(analyticsCatalog);
  const {
    period,
    setPeriod,
    supplier,
    setSupplier,
    status,
    setStatus,
    search,
    setSearch,
    isLoading,
    isError,
    refetch,
    reportContainers,
    suppliers,
    statuses,
    visible,
    columnRules,
    totals,
    groups,
  } = useFactoryAllContainersReportState();
  const cardLayout = useCardLayout();

  return (
    <Card className="p-4 md:p-6" data-testid="factory-all-containers-report">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-2 text-base font-semibold">
            <ContainerIcon className="h-4 w-4" /> {t("analytics.allFactoryContainers")}
          </h3>
          <p className="text-xs text-muted-foreground">{t("analytics.incomingReceived")}</p>
        </div>
        <span className="text-xs text-muted-foreground">
          {tNode("analytics.ofContainers", { count: visible.length, count2: reportContainers.length })}
        </span>
      </div>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <label className="text-xs text-muted-foreground">{t("analytics.period")}</label>
          <ReportPeriodFilter value={period} onChange={setPeriod} data-testid="factory-container-period-filter" />
        </div>
        <div className="flex min-w-[160px] flex-col gap-1">
          <label className="text-xs text-muted-foreground">{t("analytics.supplier")}</label>
          <Select value={supplier} onValueChange={setSupplier}>
            <SelectTrigger aria-label={t("analytics.supplier")} data-testid="factory-container-supplier-filter">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("analytics.allSuppliers")}</SelectItem>
              {suppliers.map(([key, name]) => (
                <SelectItem key={key} value={key}>
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex min-w-[150px] flex-col gap-1">
          <label className="text-xs text-muted-foreground">{t("analytics.status")}</label>
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger aria-label={t("analytics.status")} data-testid="factory-container-status-filter">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("analytics.allStatuses")}</SelectItem>
              {statuses.map((value) => (
                <SelectItem key={value} value={value}>
                  {value}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <SearchField
          value={search}
          onValueChange={setSearch}
          placeholder={t("analytics.searchContainers")}
          wrapperClassName="min-w-[180px] flex-1"
          data-testid="factory-container-search"
        />
      </div>
      {cardLayout ? columnRules.cardControls : visible.length ? columnRules.filterNote : columnRules.controls}
      <ContainerReportTotals count={visible.length} totals={totals} />
      {totals.estimatedCount > 0 && (
        <p className="mb-4 text-xs text-muted-foreground">{t("analytics.someGoodsValues")}</p>
      )}
      {isLoading ? (
        <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> {t("analytics.loading")}
        </div>
      ) : isError ? (
        <div className="flex items-center justify-center gap-3 py-8 text-sm text-destructive">
          {t("analytics.couldNotLoadFactory")}
          <Button variant="outline" size="sm" onClick={() => void refetch()}>
            {t("analytics.retry")}
          </Button>
        </div>
      ) : visible.length === 0 ? (
        <p className="py-12 text-center text-sm text-muted-foreground">{t("analytics.noContainersMatchSelected")}</p>
      ) : (
        <>
          <div className="hidden overflow-x-auto md:block phone-land:hidden">
            <Table mobileLayout="scroll">
              <FactoryContainerReportHeader renderFilter={columnRules.render} />
              {groups.map(([key, group]) => (
                <TableBody key={key}>
                  {group.rows.map((container) => {
                    const amount = goodsAmount(container);
                    return (
                      <TableRow key={container.id} data-testid={`factory-report-container-${container.id}`}>
                        <TableCell className="font-mono text-xs">{container.containerNumber}</TableCell>
                        <TableCell className="text-sm">{container.supplierName || t("analytics.noSupplier")}</TableCell>
                        <TableCell className="text-xs">{factoryReportStatus(container.status)}</TableCell>
                        <TableCell className="text-end font-mono text-xs">
                          {tNode("analytics.kgText", { totalKg: formatQuantity(number(container.totalKg)) })}
                        </TableCell>
                        <TableCell className="text-end font-mono text-xs">
                          {amount
                            ? `${formatGoods(amount.amount, container.currencyCode || "USD")}${amount.estimated ? " *" : ""}`
                            : "—"}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                  <TableRow className="bg-muted/30 font-medium">
                    <TableCell colSpan={3}>
                      {tNode("analytics.containersText", { name: group.name, count: group.rows.length })}
                    </TableCell>
                    <TableCell className="text-end font-mono text-xs">
                      {tNode("analytics.kgLabel", { weight: formatQuantity(group.weight) })}
                    </TableCell>
                    <TableCell />
                  </TableRow>
                </TableBody>
              ))}
            </Table>
          </div>
          <div className="space-y-2 md:hidden phone-land:block">
            {visible.map((container) => {
              const amount = goodsAmount(container);
              return (
                <div
                  key={container.id}
                  className="rounded-md border p-3"
                  data-testid={`factory-report-container-mobile-${container.id}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-mono text-sm font-semibold">{container.containerNumber}</span>
                    <span className="text-xs text-muted-foreground">{factoryReportStatus(container.status)}</span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {container.supplierName || t("analytics.noSupplier")}
                  </p>
                  <div className="mt-2 flex justify-between gap-2 border-t pt-2 text-xs">
                    <span>{tNode("analytics.kgText", { totalKg: formatQuantity(number(container.totalKg)) })}</span>
                    <span className="font-mono">
                      {amount
                        ? `${formatGoods(amount.amount, container.currencyCode || "USD")}${amount.estimated ? " *" : ""}`
                        : "—"}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </Card>
  );
}

function FactoryContainerReportHeader({
  renderFilter,
}: {
  renderFilter: ReturnType<typeof useFactoryAllContainersReportState>["columnRules"]["render"];
}) {
  const { t } = useModuleTranslation(analyticsCatalog);
  return (
    <TableHeader className="sticky top-0 z-10 bg-background">
      <TableRow>
        <TableHead>{renderFilter("container", "desktop")}</TableHead>
        <TableHead>{renderFilter("supplier", "desktop")}</TableHead>
        <TableHead>{renderFilter("status", "desktop")}</TableHead>
        <TableHead className="text-end">{renderFilter("totalKg", "desktop")}</TableHead>
        <TableHead className="text-end">{t("analytics.goodsValue")}</TableHead>
      </TableRow>
    </TableHeader>
  );
}
