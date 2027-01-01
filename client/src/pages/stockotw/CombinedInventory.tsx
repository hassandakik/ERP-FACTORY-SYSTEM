import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
import type { Dispatch, ReactNode, SetStateAction } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { Layers, ChevronRight, List, FolderOpen, Loader2, RefreshCw } from "lucide-react";
import { ExportButton } from "@/components/export/ReportExportMenu";
import { formatQuantity } from "@/lib/format";
import { PageHeader } from "@/components/PageHeader";
import type { CombinedInventoryProps, StockGroupSummary } from "./CombinedInventoryTypes";
import { useCombinedInventoryState } from "./useCombinedInventoryState";
import { GroupsView, ItemsTable } from "./CombinedInventoryItemsTable";
import { SearchField } from "@/components/ui/search-field";
import { ErrorState } from "@/components/ui/page-state";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockotwCatalog, stockotwText, StockotwMessage } from "@/i18n/catalog/stockotw";

// A render helper rather than a component: the loading tree must share its root <div> and
// PageHeader with the loaded tree, so the header actions (e.g. Back to Stock OTW) stay mounted.
function renderCombinedInventoryLoading(headerActions: ReactNode) {
  return (
    <div className="space-y-4">
      <PageHeader title={stockotwText("stockotw.combinedInventory")}>{headerActions}</PageHeader>
      <div className="flex flex-wrap gap-3">
        {[1, 2, 3, 4, 5].map((i) => (
          <Skeleton key={i} className="h-10 w-32 rounded-lg" />
        ))}
      </div>
      <Skeleton className="h-10 w-full rounded-md" />
      <div className="space-y-2">
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <Skeleton key={i} className="h-14 w-full rounded-xl" />
        ))}
      </div>
    </div>
  );
}

export default function CombinedInventory(props: CombinedInventoryProps) {
  const { t, tNode } = useModuleTranslation(stockotwCatalog);
  const {
    inventoryPage,
    isInventoryError,
    drillGroup,
    filteredAll,
    formatAmount,
    groupItems,
    handleExport,
    headerActions,
    includeZero,
    inventoryRows,
    inventoryTotal,
    inventoryTotalPages,
    filtersReady,
    inventoryComplete,
    filterLoadError,
    loadingFullInventory,
    loadAllInventory,
    filterScope,
    costFieldsAllowed,
    isDrillMode,
    isFetchingInventory,
    isLoading,
    isLoadingOtw,
    loadedOtwCount,
    otwContainers,
    refetchInventory,
    search,
    setIncludeZero,
    setSearch,
    setSelectedGroupId,
    setViewMode,
    stockGroups,
    totals,
    viewMode,
  } = useCombinedInventoryState(props);

  if (isLoading) return renderCombinedInventoryLoading(headerActions);
  if (isInventoryError && !inventoryPage) {
    return (
      <div className="space-y-4">
        <PageHeader title={t("stockotw.combinedInventory")}>{headerActions}</PageHeader>
        <ErrorState onAction={() => void refetchInventory()} actionLabel={t("stockotw.tryAgain")} />
      </div>
    );
  }

  const renderExportButton = () => (
    <div className="flex flex-wrap gap-2 items-center">
      <SearchField
        value={search}
        onValueChange={setSearch}
        placeholder={isDrillMode ? t("stockotw.searchItemsInThis") : t("stockotw.searchStockItems")}
        wrapperClassName="flex-1 min-w-[200px]"
        data-testid="input-search-combined"
      />
      {!isDrillMode && (
        <div className="flex gap-1">
          <Button
            size="sm"
            variant={viewMode === "groups" ? "default" : "outline"}
            onClick={() => {
              setViewMode("groups");
              setSelectedGroupId(undefined);
            }}
            data-testid="button-view-groups"
          >
            <FolderOpen className="h-3.5 w-3.5 me-1.5" />
            {t("stockotw.byGroup")}
          </Button>
          <Button
            size="sm"
            variant={viewMode === "all" ? "default" : "outline"}
            onClick={() => setViewMode("all")}
            data-testid="button-view-all"
          >
            <List className="h-3.5 w-3.5 me-1.5" />
            {t("stockotw.viewAll")}
          </Button>
        </div>
      )}
      <label className="flex items-center gap-2 cursor-pointer select-none" data-testid="toggle-include-zero">
        <Checkbox checked={includeZero} onCheckedChange={(v) => setIncludeZero(!!v)} id="include-zero" />
        <span className="text-sm text-muted-foreground">{t("stockotw.includeZeroStock")}</span>
      </label>
      {isDrillMode && <ExportButton size="sm" onClick={voidAsync(handleExport)} data-testid="button-export-excel" />}
    </div>
  );
  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Header */}
      {isDrillMode ? (
        <CombinedInventoryHeader
          drillGroup={drillGroup}
          setSelectedGroupId={setSelectedGroupId}
          headerActions={headerActions}
        />
      ) : (
        <PageHeader
          title={t("stockotw.combinedInventory")}
          subtitle={t("stockotw.inTransitOtwIn")}
          icon={<Layers className="h-5 w-5" />}
        >
          {headerActions}
          <Button
            variant="outline"
            size="sm"
            onClick={() => refetchInventory()}
            disabled={isFetchingInventory}
            data-testid="button-refresh-inventory"
          >
            <RefreshCw className={`h-3.5 w-3.5 mr-1.5${isFetchingInventory ? " animate-spin" : ""}`} />
            {t("stockotw.refresh")}
          </Button>
          <ExportButton size="sm" onClick={voidAsync(handleExport)} data-testid="button-export-excel" />
        </PageHeader>
      )}

      {/* Stats bar */}
      {renderStatItems({ totals, isLoadingOtw, loadedOtwCount, otwContainers, costFieldsAllowed, formatAmount })}
      {/* Filter row */}
      {renderExportButton()}

      {/* Partial-load notice — only shown when total rows exceed the first page */}
      {inventoryTotalPages > 1 && (
        <p className="text-xs text-muted-foreground -mt-2">
          {tNode("stockotw.showingFirstOfInventory", {
            count: inventoryRows.length.toLocaleString(),
            inventoryTotal: inventoryTotal.toLocaleString(),
          })}
        </p>
      )}

      {!filtersReady && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <span>{filterLoadError ? t("stockotw.someInventoryDataCould") : t("stockotw.columnFiltersRequireThe")}</span>
          {!inventoryComplete && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={loadAllInventory}
              disabled={loadingFullInventory}
            >
              {loadingFullInventory ? t("stockotw.loadingAllInventory") : t("stockotw.loadAllInventoryFor")}
            </Button>
          )}
        </div>
      )}

      {/* Content */}
      {viewMode === "groups" && !isDrillMode ? (
        <GroupsView
          groups={stockGroups}
          filtersReady={filtersReady}
          filterScope={filterScope}
          costFieldsAllowed={costFieldsAllowed}
          onSelectGroup={setSelectedGroupId}
          formatAmount={formatAmount}
          isLoadingOtw={isLoadingOtw}
        />
      ) : isDrillMode ? (
        <ItemsTable
          rows={groupItems}
          filtersReady={filtersReady}
          filterScope={filterScope}
          costFieldsAllowed={costFieldsAllowed}
          formatAmount={formatAmount}
          emptyMessage={t("stockotw.noItemsMatchYour")}
        />
      ) : (
        <ItemsTable
          rows={filteredAll}
          filtersReady={filtersReady}
          filterScope={filterScope}
          costFieldsAllowed={costFieldsAllowed}
          formatAmount={formatAmount}
          emptyMessage={t("stockotw.noStockItemsFound")}
        />
      )}
    </div>
  );
}

function CombinedInventoryHeader({
  drillGroup,
  setSelectedGroupId,
  headerActions,
}: {
  drillGroup: StockGroupSummary | null | undefined;
  setSelectedGroupId: Dispatch<SetStateAction<number | null | undefined>>;
  headerActions: ReactNode;
}) {
  const { t } = useModuleTranslation(stockotwCatalog);
  return (
    <PageHeader
      title={drillGroup?.stockGroupName}
      icon={<FolderOpen className="h-5 w-5" />}
      onBack={() => setSelectedGroupId(undefined)}
      meta={
        <>
          <button
            type="button"
            className="hover:text-foreground transition-colors"
            onClick={() => setSelectedGroupId(undefined)}
            data-testid="button-back-to-groups"
          >
            {t("stockotw.combinedInventory")}
          </button>
          <ChevronRight className="h-3 w-3 rtl:-scale-x-100" />
          <span className="text-foreground font-medium">{drillGroup?.stockGroupName}</span>
        </>
      }
    >
      {headerActions}
    </PageHeader>
  );
}

function renderStatItems({
  totals,
  isLoadingOtw,
  loadedOtwCount,
  otwContainers,
  costFieldsAllowed,
  formatAmount,
}: {
  totals: ReturnType<typeof useCombinedInventoryState>["totals"];
  isLoadingOtw: boolean;
  loadedOtwCount: number;
  otwContainers: ReturnType<typeof useCombinedInventoryState>["otwContainers"];
  costFieldsAllowed: boolean;
  formatAmount: ReturnType<typeof useCombinedInventoryState>["formatAmount"];
}) {
  return (
    <div className="flex flex-wrap gap-3">
      <div className="flex items-center gap-2 bg-muted/60 rounded-lg px-3 py-2">
        <span className="text-sm font-semibold" data-testid="stat-items">
          {totals.items.toLocaleString()}
        </span>
        <span className="text-xs text-muted-foreground">{uiLabel("items")}</span>
      </div>
      <div className="flex items-center gap-2 bg-brand/10 rounded-lg px-3 py-2">
        {isLoadingOtw ? <Loader2 className="h-3.5 w-3.5 animate-spin text-brand-soft-foreground" /> : null}
        <span className="text-sm font-semibold font-mono text-brand-soft-foreground" data-testid="stat-otw">
          {formatQuantity(totals.otwQty, 0)}
        </span>
        <span className="text-xs text-muted-foreground">
          <StockotwMessage
            k="stockotw.otwQty"
            params={{ value: isLoadingOtw ? ` (${loadedOtwCount}/${otwContainers.length})` : "" }}
          />
        </span>
      </div>
      <div className="flex items-center gap-2 bg-muted/60 rounded-lg px-3 py-2">
        <span className="text-sm font-semibold font-mono" data-testid="stat-inhand">
          {formatQuantity(totals.inHandQty, 0)}
        </span>
        <span className="text-xs text-muted-foreground">
          <StockotwMessage k="stockotw.inHandQty" />
        </span>
      </div>
      <div className="flex items-center gap-2 bg-muted/60 rounded-lg px-3 py-2">
        <span className="text-sm font-semibold font-mono" data-testid="stat-total">
          {formatQuantity(totals.totalQty, 0)}
        </span>
        <span className="text-xs text-muted-foreground">{uiLabel("totalQty")}</span>
      </div>
      {costFieldsAllowed && (
        <div className="flex items-center gap-2 bg-primary/10 rounded-lg px-3 py-2">
          <span className="text-sm font-semibold font-mono text-primary">{formatAmount(totals.combinedValue)}</span>
          <span className="text-xs text-muted-foreground">{uiLabel("totalValue")}</span>
        </div>
      )}
    </div>
  );
}
