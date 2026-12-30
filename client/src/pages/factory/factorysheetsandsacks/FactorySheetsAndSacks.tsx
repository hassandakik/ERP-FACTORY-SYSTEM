import type { JSX } from "react";
import { TabsList, PillTabButton } from "@/components/ui/tabs";
import { Suspense } from "react";
import { lazyRetry as lazy } from "@/lib/lazyRetry";
import { Card, CardContent } from "@/components/ui/card";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Layers, Loader2, Package, ShoppingBag, History, Wallet } from "lucide-react";
import { ErrorState, LoadingState } from "@/components/ui/page-state";
import { RestrictedTabsState } from "@/components/RestrictedTabsState";
import { PageHeader } from "@/components/PageHeader";
import { useFactorySheetsAndSacksState, type EmbeddablePageProps } from "./useFactorySheetsAndSacksState";
import { FactorySheetsAndSacksCardSection } from "./FactorySheetsAndSacksCardSection";
import { FactorySheetsAndSacksSection } from "./FactorySheetsAndSacksSection";
import { FactoryHubAccessState } from "../FactoryHubAccessState";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog, factoryStockText } from "@/i18n/catalog/factory-stock";
// Optional workflows should not extend the initial stock tab's JavaScript load.
const ItemFormDialog = lazy(() =>
  import("./components/ItemFormDialog").then((module) => ({ default: module.ItemFormDialog }))
);
const DeductDialog = lazy(() =>
  import("./components/DeductDialog").then((module) => ({ default: module.DeductDialog }))
);
const RestockDialog = lazy(() =>
  import("./components/RestockDialog").then((module) => ({ default: module.RestockDialog }))
);
const MovementLog = lazy(() => import("./components/MovementLog").then((module) => ({ default: module.MovementLog })));

/** `embedded`: rendered as the Overview hub "Sheets & Sacks" tab, whose PageHeader already titles the page. */
export default function FactorySheetsAndSacks(props: EmbeddablePageProps) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const formatUsd = useDisplayUsdFormatter();
  const {
    accessReady,
    companyId,
    addItemButton,
    allVisibleSelected,
    canEdit,
    colTotals,
    columnVisible,
    deductItem,
    deleteItem,
    deleteMutation,
    editItem,
    effectiveTab,
    embedded,
    exportStock,
    filtered,
    accessQuery,
    itemsQuery,
    items,
    restockItem,
    search,
    selectedIds,
    selectedVisibleCount,
    setActiveTab,
    setDeductItem,
    setDeleteItem,
    setEditItem,
    setHiddenColumns,
    setRestockItem,
    setSearch,
    setSelectedIds,
    setShowAddDialog,
    setTypeFilter,
    showAddDialog,
    showMovements,
    showStock,
    someVisibleSelected,
    stats,
    toggleVisibleSelection,
    typeBadge,
    typeFilter,
  } = useFactorySheetsAndSacksState(props);

  const renderItemFormDialog = () => (
    <Suspense fallback={<div className="p-4 text-sm text-muted-foreground">{t("factory-stock.loadingEditor")}</div>}>
      {(showAddDialog || editItem) && (
        <ItemFormDialog
          open={showAddDialog || !!editItem}
          onClose={() => {
            setShowAddDialog(false);
            setEditItem(null);
          }}
          existing={editItem}
        />
      )}
      {deductItem && <DeductDialog open={!!deductItem} onClose={() => setDeductItem(null)} item={deductItem} />}
      {restockItem && <RestockDialog open={!!restockItem} onClose={() => setRestockItem(null)} item={restockItem} />}
    </Suspense>
  );
  return (
    <div className="space-y-5 p-4 sm:p-6">
      {/* Visual refresh: existing stock KPIs, permissions and mutations stay unchanged. */}
      {renderStockHeader(embedded, canEdit, showStock, addItemButton)}

      {effectiveTab && itemsQuery.data !== undefined && (!itemsQuery.isError || items.length > 0) && (
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {[
            {
              label: t("factory-stock.totalSheets"),
              value: stats.sheets.toLocaleString(),
              detail: factoryStockText("factory-stock.value2", { sheetValue: formatUsd(stats.sheetValue, 2) }),
              icon: Layers,
              colors: "bg-blue-50 border-blue-200/80 dark:bg-blue-950 dark:border-blue-500/40",
              iconColors: "bg-blue-600 text-white",
            },
            {
              label: t("factory-stock.totalSacks"),
              value: stats.sacks.toLocaleString(),
              detail: factoryStockText("factory-stock.value3", { sackValue: formatUsd(stats.sackValue, 2) }),
              icon: ShoppingBag,
              colors: "bg-success-soft border-emerald-200/80 dark:bg-card dark:border-emerald-500/40",
              iconColors: "bg-emerald-600 text-white",
            },
            {
              label: t("factory-stock.allItems"),
              value: items.length.toLocaleString(),
              detail: factoryStockText("factory-stock.activeInventoryEntries"),
              icon: Package,
              colors: "bg-blue-50 border-violet-200/80 dark:bg-blue-950 dark:border-violet-500/40",
              iconColors: "bg-violet-600 text-white",
            },
            {
              label: t("factory-stock.totalValue"),
              value: formatUsd(stats.totalValue, 2),
              detail: factoryStockText("factory-stock.currentInventoryValue"),
              icon: Wallet,
              colors: "bg-warning-soft border-amber-200/80 dark:bg-card dark:border-amber-500/40",
              iconColors: "bg-amber-600 text-white",
            },
          ].map((metric) => (
            <Card
              key={metric.label}
              className={`relative overflow-hidden rounded-2xl border shadow-sm ${metric.colors}`}
            >
              <CardContent className="relative flex min-h-32 flex-col justify-between p-4 sm:p-5">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -bottom-14 -end-10 h-28 w-36 rounded-full border-[16px] border-white/20 dark:border-white/5"
                />
                <div className="flex items-center gap-2.5">
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl shadow-sm ${metric.iconColors}`}
                  >
                    <metric.icon className="h-4 w-4" />
                  </span>
                  <span className="text-xs font-semibold text-foreground sm:text-sm">{metric.label}</span>
                </div>
                <div className="mt-3">
                  <div className="text-2xl font-extrabold tracking-tight text-foreground dark:text-white sm:text-[28px]">
                    {metric.value}
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground">{metric.detail}</div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Tab switcher */}
      {!accessReady ? (
        <FactoryHubAccessState query={accessQuery} companyId={companyId} className="m-0" />
      ) : effectiveTab ? (
        <TabsList aria-label={t("factory-stock.sheetsAndSacksSections")} className="w-max max-w-full">
          {showStock && (
            <PillTabButton onClick={() => setActiveTab("stock")} selected={effectiveTab === "stock"}>
              <Layers className="h-4 w-4" />
              {t("factory-stock.currentStock")}
            </PillTabButton>
          )}
          {showMovements && (
            <PillTabButton onClick={() => setActiveTab("movements")} selected={effectiveTab === "movements"}>
              <History className="h-4 w-4" />
              {t("factory-stock.movementLog")}
            </PillTabButton>
          )}
        </TabsList>
      ) : (
        <RestrictedTabsState />
      )}

      {/* ─── CURRENT STOCK TAB ───────────────────────────────────────────── */}
      {effectiveTab === "stock" && (
        <>
          <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm dark:border-slate-700/60 dark:bg-card">
            <FactorySheetsAndSacksSection
              columnVisible={columnVisible}
              exportStock={exportStock}
              filtered={filtered}
              items={items}
              search={search}
              selectedVisibleCount={selectedVisibleCount}
              setHiddenColumns={setHiddenColumns}
              setSearch={setSearch}
              setTypeFilter={setTypeFilter}
              typeFilter={typeFilter}
            />

            {/* Table */}
            <FactorySheetsAndSacksCardSection
              allVisibleSelected={allVisibleSelected}
              canEdit={canEdit}
              colTotals={colTotals}
              columnVisible={columnVisible}
              filtered={filtered}
              itemsQuery={itemsQuery}
              items={items}
              selectedIds={selectedIds}
              setDeductItem={setDeductItem}
              setDeleteItem={setDeleteItem}
              setEditItem={setEditItem}
              setRestockItem={setRestockItem}
              setSelectedIds={setSelectedIds}
              setShowAddDialog={setShowAddDialog}
              someVisibleSelected={someVisibleSelected}
              toggleVisibleSelection={toggleVisibleSelection}
              typeBadge={typeBadge}
            />
          </div>
        </>
      )}

      {/* ─── MOVEMENT LOG TAB ─────────────────────────────────────────────── */}
      {effectiveTab === "movements" && (
        <>
          {itemsQuery.isError && (
            <ErrorState
              title={t("factory-stock.couldNotLoadSheets")}
              description={itemsQuery.data ? t("factory-stock.showingTheLastLoaded3") : itemsQuery.error?.message}
              actionLabel={t("factory-stock.retry")}
              onAction={() => void itemsQuery.refetch()}
              actionPending={itemsQuery.isFetching}
            />
          )}
          <Suspense fallback={<LoadingState title={t("factory-stock.loadingMovements")} />}>
            <MovementLog items={items} />
          </Suspense>
        </>
      )}
      {/* Dialogs */}
      {renderItemFormDialog()}

      <AlertDialog open={!!deleteItem} onOpenChange={(v) => !v && setDeleteItem(null)}>
        <AlertDialogContent>
          <DeleteItemAlertDialogHeader deleteItem={deleteItem} />
          <AlertDialogFooter>
            <AlertDialogCancel>{t("factory-stock.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => deleteItem && deleteMutation.mutate(deleteItem.id)}
              disabled={deleteMutation.isPending}
            >
              {deleteMutation.isPending && <Loader2 className="h-4 w-4 me-1 animate-spin" />}
              {t("factory-stock.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function DeleteItemAlertDialogHeader({
  deleteItem,
}: {
  deleteItem: ReturnType<typeof useFactorySheetsAndSacksState>["deleteItem"];
}) {
  const { t, tNode } = useModuleTranslation(factoryStockCatalog);
  return (
    <AlertDialogHeader>
      <AlertDialogTitle>{t("factory-stock.deleteItem")}</AlertDialogTitle>
      <AlertDialogDescription>
        {tNode("factory-stock.deleteThisCannotBe", { name: <strong>{deleteItem?.name}</strong> })}
      </AlertDialogDescription>
    </AlertDialogHeader>
  );
}

function renderStockHeader(embedded: boolean, canEdit: boolean, showStock: boolean, addItemButton: JSX.Element) {
  return embedded ? (
    // Overview hub tab: the hub PageHeader titles the page; keep the action only.
    canEdit && showStock && <div className="flex justify-end">{addItemButton}</div>
  ) : (
    <PageHeader
      title={factoryStockText("factory-stock.sheetsSacks")}
      subtitle={factoryStockText("factory-stock.trackPackagingMaterialsInvento")}
      icon={<Layers className="h-5 w-5" />}
    >
      {canEdit && showStock && addItemButton}
    </PageHeader>
  );
}
