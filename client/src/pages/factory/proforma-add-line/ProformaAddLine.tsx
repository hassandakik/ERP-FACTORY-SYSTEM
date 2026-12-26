import { ArrowLeft, Check, Plus, Search, X, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NumericInput } from "@/components/ui/numeric-input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { formatNumber } from "@/lib/formatNumber";
import { PageHeader } from "@/components/PageHeader";
import { SearchField } from "@/components/ui/search-field";
import { ViewUsdText } from "@/components/ViewUsd";
import { useProformaAddLineState } from "./useProformaAddLineState";
import { EmptyState, ErrorState } from "@/components/ui/page-state";
import { ghostIcon } from "../shared/proformaA11y";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog, factorySalesText } from "@/i18n/catalog/factory-sales";

export default function ProformaAddLine() {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const {
    allItems,
    refetchItems,
    itemsError,
    addMutation,
    autoSave,
    autoSaveCountdown,
    clearAutoSaveTimers,
    filtered,
    getEffectiveWeight,
    goBack,
    groupFilter,
    groups,
    handleSelectItem,
    isAdded,
    isSelected,
    itemsLoading,
    price,
    proformaName,
    qty,
    search,
    selectedItem,
    setGroupFilter,
    setPrice,
    setQty,
    setSearch,
    setSelectedItem,
    toggleAutoSave,
  } = useProformaAddLineState();

  const renderViewUsdText = () => (
    <div
      className={`flex-1 overflow-y-auto px-4 ${selectedItem ? "pb-[calc(11rem+env(safe-area-inset-bottom))]" : "pb-6"}`}
    >
      {itemsLoading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 mt-2">
          {Array.from({ length: 12 }).map((_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      ) : itemsError && allItems.length === 0 ? (
        <ErrorState onAction={() => void refetchItems()} actionLabel={t("factory-sales.tryAgain2")} className="mt-2" />
      ) : filtered.length === 0 ? (
        <EmptyState icon={Search} title={t("factory-sales.noItemsFound")} className="mt-2" />
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 mt-2">
          {filtered.map((item) => {
            const added = isAdded(item);
            const selected = isSelected(item);
            const effectiveWt = getEffectiveWeight(item);
            const wt = effectiveWt ? parseFloat(effectiveWt) : null;
            const wtFromBaleProduct = !item.weightPerBaleKg || parseFloat(item.weightPerBaleKg) === 0;
            return (
              <button
                key={item.id}
                onClick={() => !added && handleSelectItem(item)}
                disabled={added}
                className={`relative text-start rounded-md border p-3 transition-colors flex flex-col gap-1
                    ${added ? "opacity-50 cursor-default bg-muted" : "cursor-pointer"}
                    ${selected ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-border bg-card hover-elevate"}
                  `}
                data-testid={`button-item-${item.id}`}
              >
                {added && (
                  <span className="absolute top-2 end-2 bg-green-500 text-white rounded-full p-0.5">
                    <Check className="h-3 w-3" />
                  </span>
                )}
                {selected && !added && (
                  <span className="absolute top-2 end-2 bg-primary text-primary-foreground rounded-full p-0.5">
                    <Check className="h-3 w-3" />
                  </span>
                )}
                <p className="text-sm font-medium leading-snug line-clamp-2 pe-5">{item.name}</p>
                {item.code && <p className="text-xs font-mono text-muted-foreground">{item.code}</p>}
                {wt !== null && (
                  <p className="text-xs text-muted-foreground mt-auto">
                    {formatNumber(wt)} kg/bale{wtFromBaleProduct && wt > 0 ? " *" : ""}
                  </p>
                )}
                {item.salePrice && parseFloat(item.salePrice) > 0 && (
                  <ViewUsdText as="p" className="text-xs text-muted-foreground" value={parseFloat(item.salePrice)} />
                )}
                {item.stockGroup?.name && (
                  <Badge variant="secondary" className="text-xs mt-1 w-fit no-default-active-elevate">
                    {item.stockGroup.name}
                  </Badge>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      {/* Header and search stick together, so the header may wrap on phones without the search bar
          (previously pinned 57px down) sliding underneath it. */}
      <div className="sticky top-0 z-20 bg-background">
        <div className="flex flex-wrap items-center gap-3 border-b px-4 py-3">
          <BackButton goBack={goBack} />
          <div className="min-w-40 flex-1">
            <p className="text-xs text-muted-foreground">{t("factory-sales.addingLineTo")}</p>
            <PageHeader title={proformaName} />
          </div>
          {/* Autosave toggle */}
          <button
            onClick={toggleAutoSave}
            className={`flex items-center gap-1.5 px-3 h-9 rounded-md border text-sm font-medium transition-colors ${
              autoSave
                ? "bg-success-soft border-success-soft-border text-success-soft-foreground"
                : "bg-background border-border text-muted-foreground"
            }`}
            data-testid="button-autosave-toggle"
            title={autoSave ? t("factory-sales.autosaveOnItemsAdded") : t("factory-sales.autosaveOffPressAdd")}
          >
            <Zap className={`h-4 w-4 ${autoSave ? "fill-green-500 text-success-soft-foreground" : ""}`} />
            <span className="hidden sm:inline">{t("factory-sales.autosave")}</span>
            <span
              className={`w-8 h-4 rounded-full relative transition-colors ${autoSave ? "bg-green-500" : "bg-muted-foreground/30"}`}
            >
              <span
                className={`absolute top-0.5 w-3 h-3 rounded-full bg-white shadow-sm transition-transform ${autoSave ? "translate-x-4" : "translate-x-0.5"}`}
              />
            </span>
          </button>
          <Button variant="outline" size="sm" onClick={goBack} data-testid="button-done">
            {t("factory-sales.done")}
          </Button>
        </div>

        {/* Search + Group filters */}
        <div className="border-b px-4 py-2 space-y-2">
          <SearchField
            placeholder={t("factory-sales.searchByNameOr")}
            value={search}
            onValueChange={setSearch}
            autoFocus
            data-testid="input-search"
            clearTestId="button-clear-search"
          />
          {groups.length > 1 && (
            <div className="flex gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
              {groups.map((g) => (
                <button
                  key={g}
                  onClick={() => setGroupFilter(g)}
                  className={`shrink-0 text-xs px-2.5 py-1 rounded-full border transition-colors ${
                    groupFilter === g
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-background text-muted-foreground border-border hover-elevate"
                  }`}
                  data-testid={`button-group-${g}`}
                >
                  {g === "all" ? t("factory-sales.all2") : g}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Item count */}
      <div className="px-4 pt-2 pb-1">
        <p className="text-xs text-muted-foreground">{itemCountLabel(itemsLoading, filtered, search)}</p>
      </div>
      {/* Items grid — padded at bottom for the sticky bar (literal classes so Tailwind emits them,
          plus the home-indicator inset the bar sits above) */}
      {renderViewUsdText()}

      {/* Sticky bottom panel when item selected */}
      {selectedItem && (
        <div className="fixed bottom-[var(--mobile-bottom-nav-height,0px)] start-0 end-0 z-30 bg-background border-t shadow-lg px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {/* Autosave progress bar */}
          {autoSave && autoSaveCountdown > 0 && (
            <div className="absolute top-0 start-0 end-0 h-1 bg-muted overflow-hidden rounded-none">
              <div
                className="h-full bg-green-500 transition-all duration-100"
                style={{ width: `${autoSaveCountdown}%` }}
              />
            </div>
          )}
          <div className="max-w-2xl mx-auto">
            <div className="flex items-start gap-3 mb-3">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-semibold truncate">{selectedItem.name}</p>
                  {autoSave && (
                    <span className="text-xs text-success-soft-foreground flex items-center gap-0.5 shrink-0">
                      <Zap className="h-3 w-3 fill-green-500" />
                      {addMutation.isPending ? t("factory-sales.saving") : t("factory-sales.autoAdding")}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-3 mt-0.5">
                  <p className="text-xs text-muted-foreground font-mono">{selectedItem.code}</p>
                  {(() => {
                    const ew = getEffectiveWeight(selectedItem);
                    if (!ew || parseFloat(ew) === 0) return null;
                    const fromBaleProduct =
                      !selectedItem.weightPerBaleKg || parseFloat(selectedItem.weightPerBaleKg) === 0;
                    return (
                      <p className="text-xs text-muted-foreground">
                        {formatNumber(parseFloat(ew))} kg/bale
                        {fromBaleProduct ? ` ${t("factory-sales.fromProduct")}` : ""}
                      </p>
                    );
                  })()}
                </div>
              </div>
              <ClearSelectionButton setSelectedItem={setSelectedItem} clearAutoSaveTimers={clearAutoSaveTimers} />
            </div>
            <div className="flex gap-3 items-end">
              <div className="flex-1">
                <label className="text-xs font-medium mb-1 block text-muted-foreground">
                  {t("factory-sales.quantityBales")}
                </label>
                <NumericInput
                  min="1"
                  placeholder={t("factory-sales.qty")}
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "ArrowUp" || e.key === "ArrowDown") e.preventDefault();
                    if (e.key === "Enter" && qty && price) addMutation.mutate();
                  }}
                  data-testid="input-qty"
                />
              </div>
              <div className="flex-1">
                <label className="text-xs font-medium mb-1 block text-muted-foreground">
                  {t("factory-sales.pricePerBaleUsd")}
                </label>
                <NumericInput
                  step="0.01"
                  placeholder="0.00"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "ArrowUp" || e.key === "ArrowDown") e.preventDefault();
                    if (e.key === "Enter" && qty && price) addMutation.mutate();
                  }}
                  data-testid="input-price"
                />
              </div>
              <Button
                onClick={() => {
                  clearAutoSaveTimers();
                  addMutation.mutate();
                }}
                disabled={!qty || !price || addMutation.isPending}
                data-testid="button-add-line"
              >
                <Plus className="h-4 w-4 me-1" />
                {addMutation.isPending ? t("factory-sales.adding") : t("factory-sales.add")}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function BackButton({ goBack }: { goBack: ReturnType<typeof useProformaAddLineState>["goBack"] }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <Button size="icon" variant="ghost" onClick={goBack} aria-label={t("factory-sales.back")} data-testid="button-back">
      <ArrowLeft className="h-4 w-4 rtl:-scale-x-100" />
    </Button>
  );
}

function itemCountLabel(itemsLoading: boolean, filtered: { length: number }, search: string) {
  return itemsLoading
    ? factorySalesText("factory-sales.loading5")
    : factorySalesText("factory-sales.items3", {
        count: filtered.length,
        count2: String(filtered.length),
        value: String(search ? ` ${factorySalesText("factory-sales.matching", { search: String(search) })}` : ""),
      });
}

function ClearSelectionButton({
  setSelectedItem,
  clearAutoSaveTimers,
}: {
  setSelectedItem: ReturnType<typeof useProformaAddLineState>["setSelectedItem"];
  clearAutoSaveTimers: ReturnType<typeof useProformaAddLineState>["clearAutoSaveTimers"];
}) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <Button
      {...ghostIcon(t("factory-sales.clearSelection"))}
      className="shrink-0"
      onClick={() => {
        setSelectedItem(null);
        clearAutoSaveTimers();
      }}
      data-testid="button-deselect"
    >
      <X className="h-4 w-4" />
    </Button>
  );
}
