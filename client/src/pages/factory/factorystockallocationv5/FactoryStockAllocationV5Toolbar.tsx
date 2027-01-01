// Extracted from ./FactoryStockAllocationV5.tsx
import { ChevronDown, CheckCircle2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { SearchField } from "@/components/ui/search-field";
import type { useFactoryStockAllocationV5Model } from "./useFactoryStockAllocationV5Model";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

export function FactoryStockAllocationV5Toolbar({
  model,
}: {
  model: ReturnType<typeof useFactoryStockAllocationV5Model>;
}) {
  const { tNode } = useModuleTranslation(factorySalesCatalog);
  const renderButtonV5ToggleZero = () => (
    <div className="flex w-full flex-wrap items-center gap-x-4 gap-y-2 text-xs font-medium xl:w-auto">
      <ShowZeroRowsSection model={model} />
      <button
        type="button"
        onClick={() => model.setShowNegativeOnly((v) => !v)}
        data-testid="button-v5-toggle-negative-only"
        aria-pressed={model.showNegativeOnly}
        className="flex items-center gap-2 text-foreground hover:text-brand-soft-foreground"
      >
        {tNode("factory-sales.negativeOnly2", {
          span: (
            <span
              className={cn(
                "relative h-5 w-9 shrink-0 rounded-full transition-colors",
                model.showNegativeOnly ? "bg-brand" : "bg-muted-foreground/30"
              )}
            >
              <span
                className={cn(
                  "absolute top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-all",
                  model.showNegativeOnly ? "start-[18px]" : "start-0.5"
                )}
              />
            </span>
          ),
        })}
      </button>
      <button
        type="button"
        onClick={() => model.setShowGarbageWipers((v) => !v)}
        data-testid="button-v5-toggle-garbage-wipers"
        aria-pressed={model.showGarbageWipers}
        className="flex items-center gap-2 text-foreground hover:text-brand-soft-foreground"
      >
        {tNode("factory-sales.showGarbageWipers2", {
          span: (
            <span
              className={cn(
                "relative h-5 w-9 shrink-0 rounded-full transition-colors",
                model.showGarbageWipers ? "bg-brand" : "bg-muted-foreground/30"
              )}
            >
              <span
                className={cn(
                  "absolute top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-all",
                  model.showGarbageWipers ? "start-[18px]" : "start-0.5"
                )}
              />
            </span>
          ),
        })}
      </button>
    </div>
  );
  return (
    <div className="mx-3 flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-t-xl border bg-card/70 p-3 shadow-sm sm:mx-5">
      {/* Left: search + category */}
      <div className="flex w-full min-w-0 flex-wrap items-center gap-2.5 xl:w-auto">
        <SearchProductNameOrSection model={model} />

        {/* Category multi-select */}
        {model.allCategories.length > 0 && (
          <div
            ref={model.catDropRef}
            className="relative min-w-[150px] flex-1 sm:flex-none"
            data-testid="select-v5-category-filter"
          >
            <button
              onClick={() => model.setCatDropOpen((v) => !v)}
              className={cn(
                "flex h-10 w-full min-w-0 items-center justify-between gap-2 rounded-lg border px-3 text-sm font-medium transition-colors sm:min-w-[175px]",
                model.catDropOpen || model.categoryFilter.length > 0
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-input bg-background text-foreground hover:bg-accent"
              )}
            >
              <span className="truncate">{model.catLabel}</span>
              <div className="flex items-center gap-1 shrink-0">
                {/* Keeps room for the clear button laid over this spot (a button may not contain another). */}
                {model.categoryFilter.length > 0 && <span aria-hidden="true" className="h-4 w-4" />}
                <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", model.catDropOpen && "rotate-180")} />
              </div>
            </button>
            <CategoryFilterClearButton model={model} />
            {model.catDropOpen && (
              <div className="absolute start-0 top-full z-50 mt-1.5 max-h-[min(24rem,70dvh)] w-full min-w-56 overflow-y-auto rounded-lg border bg-popover shadow-lg sm:w-56">
                <SelectAllSection model={model} />
                {model.allCategories.map((cat) => {
                  const checked = model.categoryFilter.includes(cat);
                  return (
                    <button
                      key={cat}
                      onClick={() => model.toggleCategory(cat)}
                      className={cn(
                        "flex w-full items-center gap-2.5 px-3 py-2.5 text-sm transition-colors",
                        checked ? "bg-primary/10 text-primary" : "text-foreground hover:bg-accent"
                      )}
                    >
                      <div
                        className={cn(
                          "flex h-4 w-4 shrink-0 items-center justify-center rounded-sm border transition-colors",
                          checked ? "border-primary bg-primary" : "border-input"
                        )}
                      >
                        {checked && <CheckCircle2 className="h-2.5 w-2.5 text-primary-foreground" />}
                      </div>
                      {cat}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
      {/* Compact, accessible filter switches. No duplicate export/refresh buttons. */}
      {renderButtonV5ToggleZero()}
    </div>
  );
}

function ShowZeroRowsSection({ model }: { model: ReturnType<typeof useFactoryStockAllocationV5Model> }) {
  const { tNode } = useModuleTranslation(factorySalesCatalog);
  return (
    <button
      type="button"
      onClick={() => model.setHideZero((v) => !v)}
      data-testid="button-v5-toggle-zero"
      aria-pressed={!model.hideZero}
      className="flex items-center gap-2 text-foreground hover:text-brand-soft-foreground"
    >
      {tNode("factory-sales.showZeroRows", {
        span: (
          <span
            className={cn(
              "relative h-5 w-9 shrink-0 rounded-full transition-colors",
              !model.hideZero ? "bg-brand" : "bg-muted-foreground/30"
            )}
          >
            <span
              className={cn(
                "absolute top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-all",
                !model.hideZero ? "start-[18px]" : "start-0.5"
              )}
            />
          </span>
        ),
      })}
    </button>
  );
}

function SelectAllSection({ model }: { model: ReturnType<typeof useFactoryStockAllocationV5Model> }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <button
      onClick={() =>
        model.setCategoryFilter(
          model.categoryFilter.length === model.allCategories.length ? [] : [...model.allCategories]
        )
      }
      className="flex w-full items-center gap-2.5 border-b px-3 py-2.5 text-xs font-semibold text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
    >
      <CheckCircleSection model={model} />
      {t("factory-sales.selectAll")}
    </button>
  );
}

function SearchProductNameOrSection({ model }: { model: ReturnType<typeof useFactoryStockAllocationV5Model> }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <SearchField
      value={model.searchQuery}
      onValueChange={model.setSearchQuery}
      placeholder={t("factory-sales.searchProductNameOr")}
      wrapperClassName="min-w-[180px] flex-1 xl:w-[320px] xl:flex-none"
      className="h-10 rounded-lg text-sm"
      data-testid="input-v5-search"
      clearTestId="button-v5-clear-search"
    />
  );
}

/** Clears the category filter; laid over the filter button since a button may not contain another. */
function CategoryFilterClearButton({ model }: { model: ReturnType<typeof useFactoryStockAllocationV5Model> }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  if (model.categoryFilter.length === 0) return null;
  return (
    <button
      type="button"
      onClick={() => model.setCategoryFilter([])}
      aria-label={t("factory-sales.clearCategoryFilter")}
      className="absolute end-[30px] top-1/2 flex h-4 w-4 -translate-y-1/2 items-center justify-center rounded-full bg-primary/20 text-primary hover:bg-primary/30"
    >
      <X className="h-2.5 w-2.5" />
    </button>
  );
}

function CheckCircleSection({ model }: { model: ReturnType<typeof useFactoryStockAllocationV5Model> }) {
  return (
    <div
      className={cn(
        "flex h-4 w-4 items-center justify-center rounded-sm border transition-colors",
        model.categoryFilter.length === model.allCategories.length ? "border-primary bg-primary" : "border-input"
      )}
    >
      {model.categoryFilter.length === model.allCategories.length && (
        <CheckCircle2 className="h-2.5 w-2.5 text-primary-foreground" />
      )}
      {model.categoryFilter.length > 0 && model.categoryFilter.length < model.allCategories.length && (
        <div className="h-1.5 w-1.5 rounded-xs bg-primary" />
      )}
    </div>
  );
}
