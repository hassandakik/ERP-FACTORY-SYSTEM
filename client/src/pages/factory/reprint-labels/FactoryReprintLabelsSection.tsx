import type { Dispatch, SetStateAction } from "react";
// Extracted from ./FactoryReprintLabels.tsx to keep that module under the source-size cap.
import { searchAny } from "@shared/searchNormalization";
import { CheckSquare, ChevronDown, Filter, Package, Printer, Search, Square, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useFactoryReprintLabelsState } from "./useFactoryReprintLabelsState";
import { SearchField } from "@/components/ui/search-field";
import { ErrorState } from "@/components/ui/page-state";
import { FactoryReprintLabelsSectionContent } from "./FactoryReprintLabelsSectionContent";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";

export function FactoryReprintLabelsSection({
  refetchBales,
  balesError,
  allFilteredSelected,
  articleCodeFilters,
  articleCodeSearch,
  articlePickerOpen,
  balesData,
  balesLoading,
  deselectAll,
  filteredBales,
  handlePrint,
  recordChanges,
  search,
  selectAll,
  selectedIds,
  setArticleCodeFilters,
  setArticleCodeSearch,
  setArticlePickerOpen,
  setSearch,
  toggleSelect,
  uniqueArticleCodes,
}: Pick<
  ReturnType<typeof useFactoryReprintLabelsState>,
  | "allFilteredSelected"
  | "articleCodeFilters"
  | "articleCodeSearch"
  | "articlePickerOpen"
  | "balesData"
  | "balesLoading"
  | "deselectAll"
  | "filteredBales"
  | "handlePrint"
  | "recordChanges"
  | "search"
  | "selectAll"
  | "selectedIds"
  | "setArticleCodeFilters"
  | "setArticleCodeSearch"
  | "setArticlePickerOpen"
  | "setSearch"
  | "toggleSelect"
  | "uniqueArticleCodes"
  | "balesError"
  | "refetchBales"
>) {
  const { t, tNode } = useModuleTranslation(factoryStockCatalog);
  const renderFactoryReprintLabelsSectionContent = () =>
    balesLoading ? (
      <div className="space-y-2">
        {[...Array(6)].map((_, i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </div>
    ) : balesError && balesData.length === 0 ? (
      <ErrorState onAction={() => void refetchBales()} actionLabel={t("factory-stock.tryAgain2")} />
    ) : filteredBales.length === 0 ? (
      <Card className="p-8 text-center text-muted-foreground">
        <Package className="h-8 w-8 mx-auto mb-2 opacity-40" />
        {balesData.length === 0 ? t("factory-stock.noBalesInStock") : t("factory-stock.noBalesMatchThe")}
      </Card>
    ) : (
      <FactoryReprintLabelsSectionContent
        balesData={balesData}
        filteredBales={filteredBales}
        selectedIds={selectedIds}
        toggleSelect={toggleSelect}
      />
    );
  return (
    <>
      {/* Search bar + actions */}
      <div className="flex items-center gap-2 flex-wrap">
        <SearchField
          placeholder={t("factory-stock.filterByBaleName")}
          value={search}
          onValueChange={setSearch}
          wrapperClassName="flex-1 min-w-[200px]"
          data-testid="input-search-bales"
          clearTestId="button-clear-search"
        />
        <Popover open={articlePickerOpen} onOpenChange={setArticlePickerOpen}>
          <PopoverTrigger asChild>
            <Button variant="outline" size="default" className="gap-2" data-testid="button-article-code-filter">
              <Filter className="h-4 w-4" />
              {articleCodeFilters.size === 0
                ? t("factory-stock.articleCode2")
                : t("factory-stock.selected", { size: String(articleCodeFilters.size) })}
              <ChevronDown className="h-3 w-3 text-muted-foreground" />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-64 p-2" align="start">
            <SearchArticleCodesSection
              articleCodeSearch={articleCodeSearch}
              setArticleCodeSearch={setArticleCodeSearch}
            />

            {articleCodeFilters.size > 0 && (
              <button
                onClick={() => setArticleCodeFilters(new Set())}
                className="text-xs text-muted-foreground hover:text-foreground mb-2 w-full text-start"
                data-testid="button-clear-article-filters"
              >
                {tNode("factory-stock.clearAll", { size: articleCodeFilters.size })}
              </button>
            )}

            <div className="max-h-52 overflow-y-auto space-y-0.5">
              {uniqueArticleCodes
                .filter((c) => !articleCodeSearch.trim() || searchAny(articleCodeSearch, c))
                .map((code) => (
                  <label
                    key={code}
                    className="flex items-center gap-2 px-2 py-1.5 rounded-xs cursor-pointer hover-elevate text-sm"
                    data-testid={`option-article-${code}`}
                  >
                    <Checkbox
                      aria-label={code}
                      checked={articleCodeFilters.has(code)}
                      onCheckedChange={(checked) => {
                        setArticleCodeFilters((prev) => {
                          const next = new Set(prev);
                          if (checked) next.add(code);
                          else next.delete(code);
                          return next;
                        });
                      }}
                      data-testid={`checkbox-article-${code}`}
                    />
                    <span>{code}</span>
                  </label>
                ))}
              {uniqueArticleCodes.filter((c) => !articleCodeSearch.trim() || searchAny(articleCodeSearch, c)).length ===
                0 && (
                <p className="text-sm text-muted-foreground text-center py-2">
                  {t("factory-stock.noArticleCodesFound")}
                </p>
              )}
            </div>
          </PopoverContent>
        </Popover>

        <Button
          variant="outline"
          size="sm"
          onClick={allFilteredSelected ? deselectAll : selectAll}
          disabled={filteredBales.length === 0}
          data-testid="button-select-all"
        >
          {allFilteredSelected ? (
            <>
              <Square className="h-4 w-4 me-1.5" /> {t("factory-stock.deselectAll")}
            </>
          ) : (
            <>
              <CheckSquare className="h-4 w-4 me-1.5" /> {t("factory-stock.selectAll2")}
            </>
          )}
        </Button>

        {recordChanges.allowed && (
          <Button
            size="sm"
            onClick={voidAsync(handlePrint)}
            disabled={selectedIds.size === 0 || balesLoading}
            data-testid="button-print-selected"
          >
            <Printer className="h-4 w-4 me-1.5" />
            {tNode("factory-stock.print2", {
              value:
                selectedIds.size > 0
                  ? t("factory-stock.labelS2", { size: String(selectedIds.size) })
                  : t("factory-stock.selected2"),
            })}
          </Button>
        )}
      </div>

      {/* Active article code filter chips */}
      {articleCodeFilters.size > 0 && (
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-xs text-muted-foreground">{t("factory-stock.filteringBy")}</span>
          {Array.from(articleCodeFilters).map((code) => (
            <Badge
              key={code}
              variant="secondary"
              className="gap-1 cursor-pointer"
              onClick={() =>
                setArticleCodeFilters((prev) => {
                  const next = new Set(prev);
                  next.delete(code);
                  return next;
                })
              }
              data-testid={`chip-article-${code}`}
            >
              {code}
              <X className="h-3 w-3" />
            </Badge>
          ))}
          <ClearAllButton setArticleCodeFilters={setArticleCodeFilters} />
        </div>
      )}
      {/* Bale list */}
      {renderFactoryReprintLabelsSectionContent()}
    </>
  );
}

function ClearSearchButton({ setArticleCodeSearch }: { setArticleCodeSearch: (value: string) => void }) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  return (
    <button
      type="button"
      aria-label={t("factory-stock.clearArticleCodeSearch")}
      onClick={() => setArticleCodeSearch("")}
      className="absolute end-2 top-1/2 -translate-y-1/2 text-muted-foreground"
    >
      <X className="h-3.5 w-3.5" />
    </button>
  );
}

function SearchArticleCodesSection({
  articleCodeSearch,
  setArticleCodeSearch,
}: {
  articleCodeSearch: string;
  setArticleCodeSearch: Dispatch<SetStateAction<string>>;
}) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  return (
    <div className="relative mb-2">
      <Search className="absolute start-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
      <Input
        aria-label={t("factory-stock.searchArticleCodes")}
        placeholder={t("factory-stock.searchArticleCodes2")}
        value={articleCodeSearch}
        onChange={(e) => setArticleCodeSearch(e.target.value)}
        className="ps-7 h-8 text-sm"
        data-testid="input-article-code-search"
      />
      {articleCodeSearch && <ClearSearchButton setArticleCodeSearch={setArticleCodeSearch} />}
    </div>
  );
}

function ClearAllButton({ setArticleCodeFilters }: { setArticleCodeFilters: Dispatch<SetStateAction<Set<string>>> }) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  return (
    <button
      onClick={() => setArticleCodeFilters(new Set())}
      className="text-xs text-muted-foreground hover:text-foreground"
      data-testid="button-clear-all-chips"
    >
      {t("factory-stock.clearAll2")}
    </button>
  );
}
