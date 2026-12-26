import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { Truck, Loader2, MessageCircle, SlidersHorizontal, RotateCcw, Warehouse } from "lucide-react";
import { cn } from "@/lib/utils";
import { SearchField } from "@/components/ui/search-field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { truckHeaderFields } from "./gitTruckHeaders";
import { useTabTruckLocationModel } from "./TabTruckLocationModel";
import { TabTruckLocationPrintReport } from "./TabTruckLocationPrintReport";
import { TruckLocationCards } from "./TruckLocationCards";
import { TruckLocationTable } from "./TruckLocationTable";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { gitMockupCatalog } from "@/i18n/catalog/git-mockup";

/** Column filters of the truck report. */
function TruckReportFilters({ m }: { m: TruckViewProps["m"] }) {
  const { t } = useModuleTranslation(gitMockupCatalog);
  return (
    <div
      className="flex flex-wrap items-center gap-1 print:hidden"
      aria-label={t("git-mockup.truckReportColumnControls")}
    >
      {m.isPhone && truckHeaderFields.map((field) => <span key={field}>{m.columnMenus.render(field, "mobile")}</span>)}
      {m.columnMenus.active && (
        <>
          <Button type="button" size="sm" variant="ghost" onClick={m.columnMenus.clear}>
            {t("git-mockup.clearColumnFilters")}
          </Button>
          <span className="text-xs text-muted-foreground">{t("git-mockup.columnSortingStaysWithin")}</span>
        </>
      )}
    </div>
  );
}

export function TabTruckLocation() {
  const { t, tNode } = useModuleTranslation(gitMockupCatalog);
  const m = useTabTruckLocationModel();

  const containerError = m.isError && (
    <ErrorState
      title={t("git-mockup.failedToLoadContainer")}
      description={m.hasData ? t("git-mockup.showingTheLastLoaded") : m.error?.message}
      actionLabel={t("git-mockup.retry")}
      onAction={() => void m.refetch()}
      actionPending={m.isFetching}
    />
  );

  if (m.isPending || (m.isError && !m.hasData)) {
    return (
      <div className="space-y-4">
        {m.modeSelector}
        {m.isPending ? <LoadingState title={t("git-mockup.loadingContainerTracking")} /> : containerError}
      </div>
    );
  }

  const renderButton = () => m.hasData && (m.isPhone || m.columnMenus.active) && <TruckReportFilters m={m} />;
  return (
    <div className="space-y-4 pb-5">
      {containerError}
      <div className="grid gap-3 lg:grid-cols-3 xl:grid-cols-[minmax(280px,1fr)_repeat(3,minmax(0,190px))]">
        <div className="flex min-w-0 items-center rounded-xl border border-border/70 bg-card/70 px-3 py-2.5 shadow-sm lg:col-span-3 xl:col-span-1">
          {m.modeSelector}
        </div>
        <button
          type="button"
          aria-pressed={m.truckView === "with"}
          onClick={() => m.setTruckView("with")}
          data-testid="git-trucks-view-with"
          className={cn(
            "flex items-center gap-3 rounded-xl border p-3 text-start shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            m.truckView === "with"
              ? "border-violet-400/60 bg-violet-50 dark:border-violet-500/50 dark:bg-violet-500/15"
              : "border-border/70 bg-card hover:bg-muted/50"
          )}
        >
          <span className="rounded-lg bg-violet-500/10 p-2 text-violet-600 dark:text-violet-300">
            <Truck className="h-5 w-5" />
          </span>
          <span className="min-w-0">
            <span className="block text-[11px] text-muted-foreground">{t("git-mockup.withTruck")}</span>
            <strong className="block text-xl leading-tight tabular-nums">{m.withTruck.length}</strong>
          </span>
        </button>
        <button
          type="button"
          aria-pressed={m.truckView === "without"}
          onClick={() => m.setTruckView("without")}
          data-testid="git-trucks-view-without"
          className={cn(
            "flex items-center gap-3 rounded-xl border p-3 text-start shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            m.truckView === "without"
              ? "border-sky-400/60 bg-sky-50 dark:border-sky-500/50 dark:bg-sky-500/15"
              : "border-border/70 bg-card hover:bg-muted/50"
          )}
        >
          <span className="rounded-lg bg-sky-500/10 p-2 text-sky-600 dark:text-sky-300">
            <Truck className="h-5 w-5" />
          </span>
          <span className="min-w-0">
            <span className="block text-[11px] text-muted-foreground">{t("git-mockup.noTruck")}</span>
            <strong className="block text-xl leading-tight tabular-nums">{m.noTruck.length}</strong>
          </span>
        </button>
        <div className="flex items-center gap-3 rounded-xl border border-border/70 bg-card p-3 shadow-sm">
          <span className="rounded-lg bg-success-soft p-2 text-success-soft-foreground">
            <Warehouse className="h-5 w-5" />
          </span>
          <span className="min-w-0">
            <span className="block text-[11px] text-muted-foreground">{t("git-mockup.shops")}</span>
            <strong className="block text-xl leading-tight tabular-nums">{m.shops.length}</strong>
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border/70 bg-card p-2.5 shadow-sm">
        <SearchField
          value={m.searchQuery}
          onValueChange={m.setSearchQuery}
          placeholder={t("git-mockup.searchContainerPlateSupplier")}
          aria-label={t("git-mockup.searchTrackingContainers")}
          data-testid="git-trucks-search"
          wrapperClassName="min-w-[210px] flex-1"
          className="h-9 rounded-lg"
        />
        <Button
          type="button"
          size="sm"
          variant="outline"
          aria-expanded={m.showFilters}
          onClick={() => m.setShowFilters(!m.showFilters)}
          className="h-9 rounded-lg"
          data-testid="git-trucks-filters-toggle"
        >
          <SlidersHorizontal className="me-1.5 h-4 w-4" />
          {tNode("git-mockup.filters", { value: m.activeFilterCount > 0 ? " (" + m.activeFilterCount + ")" : "" })}
        </Button>
        {!m.restrictedViewer && <TruckReportButton m={m} />}
      </div>

      {m.showFilters && (
        <div
          className="flex flex-wrap items-end gap-3 rounded-xl border border-border/70 bg-muted/20 p-3"
          data-testid="git-trucks-filters"
        >
          <label className="min-w-[160px] flex-1 space-y-1 text-xs font-medium text-muted-foreground">
            {t("git-mockup.status")}
            <Select value={m.statusFilter} onValueChange={m.setStatusFilter}>
              <SelectTrigger
                aria-label={t("git-mockup.filterByStatus")}
                className="h-9 w-full rounded-lg text-sm text-foreground"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("git-mockup.allStatuses")}</SelectItem>
                {m.statusOptions.map((status) => (
                  <SelectItem key={status} value={status}>
                    {status}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
          <label className="min-w-[160px] flex-1 space-y-1 text-xs font-medium text-muted-foreground">
            {t("git-mockup.shop")}
            <Select value={m.shopFilter} onValueChange={m.setShopFilter}>
              <SelectTrigger
                aria-label={t("git-mockup.filterByShop")}
                className="h-9 w-full rounded-lg text-sm text-foreground"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("git-mockup.allShops")}</SelectItem>
                {m.shopOptions.map((shop) => (
                  <SelectItem key={shop} value={shop}>
                    {shop}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-9 rounded-lg"
            onClick={() => m.setTruckView("all")}
          >
            {t("git-mockup.allContainers")}
          </Button>
          <Button type="button" size="sm" variant="ghost" className="h-9 rounded-lg" onClick={m.resetFilters}>
            <RotateCcw className="me-1.5 h-3.5 w-3.5" /> {t("git-mockup.reset")}
          </Button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 px-0.5 text-xs text-muted-foreground">
        <span>
          {tNode("git-mockup.showingOfContainers", {
            count: <strong className="font-semibold text-foreground">{m.visibleRows.length}</strong>,
            count2: m.allContainers.length,
          })}
        </span>
        {m.truckView === "all" && <span>{t("git-mockup.allContainersWithAnd")}</span>}
      </div>
      {renderButton()}

      <TruckLocations m={m} />

      {/* Hidden Full-HD print template for WhatsApp image capture */}
      <TabTruckLocationPrintReport m={m} />
    </div>
  );
}

type TruckViewProps = { m: ReturnType<typeof useTabTruckLocationModel> };

function TruckReportButton({ m }: TruckViewProps) {
  const { t } = useModuleTranslation(gitMockupCatalog);
  return (
    <Button
      size="sm"
      onClick={voidAsync(m.sendToWhatsApp)}
      disabled={m.waSending || !m.hasData || m.withTruck.length === 0}
      data-testid="button-send-wa-truck-location"
      className="h-9 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 dark:bg-emerald-600 dark:hover:bg-emerald-500"
    >
      {m.waSending ? <Loader2 className="me-1.5 h-4 w-4 animate-spin" /> : <MessageCircle className="me-1.5 h-4 w-4" />}
      {m.waSending ? t("git-mockup.sending") : t("git-mockup.sendFullTruckReport")}
    </Button>
  );
}

function TruckLocations({ m }: TruckViewProps) {
  const { t } = useModuleTranslation(gitMockupCatalog);
  return (
    <>
      {" "}
      {!m.isError && m.visibleRows.length === 0 && (
        <EmptyState
          title={
            m.allContainers.length === 0
              ? t("git-mockup.noActiveContainersFound2")
              : t("git-mockup.noContainersMatchThe2")
          }
        />
      )}
      {/* Phones retain the concise cards, with the same live search, scope and filters. */}
      {m.isPhone && m.visibleRows.length > 0 && <TruckLocationCards m={m} />}
      {/* Center the shop names in full-width branded bars; keep the counts off to the right. */}
      {!m.isPhone && m.hasData && (m.visibleRows.length > 0 || m.columnMenus.active) && <TruckLocationTable m={m} />}
    </>
  );
}
