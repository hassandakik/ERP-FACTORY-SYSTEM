// Extracted from ./BaleProductsView1.tsx to keep that module under the source-size cap.
import { AlertCircle, ChevronDown, Eye, EyeOff, Layers3, Palette, X } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useBaleProductsView1State } from "./useBaleProductsView1State";
import { SearchField } from "@/components/ui/search-field";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { baleproductsCatalog, BaleproductsMessage } from "@/i18n/catalog/baleproducts";
import { type ClientErrorLike } from "@/lib/clientError";

import { type UseMutationResult } from "@tanstack/react-query";
import { type Dispatch, type SetStateAction } from "react";

export function BaleProductsView1Section({
  bulkToggleActiveMutation,
  canChangeExistingRecords,
  categories,
  distinctWeights,
  filterCategoryId,
  filterSource,
  sources,
  filterWeight,
  hiddenProducts,
  hideSellingPriceBP,
  noColorCount,
  searchQuery,
  selectedActiveIds,
  selectedHiddenIds,
  selectedIds,
  setFilterCategoryId,
  setFilterSource,
  setFilterWeight,
  setSearchQuery,
  setSelectedIds,
  setShowHidden,
  setShowNoColor,
  setShowZeroPrice,
  showHidden,
  showNoColor,
  showZeroPrice,
}: Pick<
  ReturnType<typeof useBaleProductsView1State>,
  | "bulkToggleActiveMutation"
  | "canChangeExistingRecords"
  | "categories"
  | "distinctWeights"
  | "filterCategoryId"
  | "filterSource"
  | "sources"
  | "filterWeight"
  | "hiddenProducts"
  | "hideSellingPriceBP"
  | "noColorCount"
  | "searchQuery"
  | "selectedActiveIds"
  | "selectedHiddenIds"
  | "selectedIds"
  | "setFilterCategoryId"
  | "setFilterSource"
  | "setFilterWeight"
  | "setSearchQuery"
  | "setSelectedIds"
  | "setShowHidden"
  | "setShowNoColor"
  | "setShowZeroPrice"
  | "showHidden"
  | "showNoColor"
  | "showZeroPrice"
>) {
  const { t, tNode } = useModuleTranslation(baleproductsCatalog);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/70 bg-slate-50 px-4 py-4 dark:border-blue-300/15 dark:bg-card  ">
      <ProductListToolbar
        selectedIds={selectedIds}
        canChangeExistingRecords={canChangeExistingRecords}
        selectedActiveIds={selectedActiveIds}
        bulkToggleActiveMutation={bulkToggleActiveMutation}
        selectedHiddenIds={selectedHiddenIds}
        setSelectedIds={setSelectedIds}
      />
      <div className="flex items-center gap-2 flex-wrap">
        <SearchField
          value={searchQuery}
          onValueChange={(value) => {
            setSearchQuery(value);
            setSelectedIds(new Set());
          }}
          placeholder={t("baleproducts.searchByNameOr")}
          wrapperClassName="w-56"
          className="h-9 rounded-xl border-border bg-white/90 text-sm shadow-sm focus-visible:ring-blue-500 dark:border-blue-300/20 dark:bg-card"
          data-testid="input-search-products"
          clearTestId="button-clear-search"
        />
        {categories && categories.length > 0 && (
          <Select
            value={filterCategoryId === null ? "all" : String(filterCategoryId)}
            onValueChange={(val) => {
              setFilterCategoryId(val === "all" ? null : Number(val));
              setSelectedIds(new Set());
            }}
          >
            <FilterTrigger
              label={t("baleproducts.category")}
              name="category"
              placeholder={t("baleproducts.allCategories")}
              width="w-40"
            />
            <SelectContent>
              <SelectItem value="all">{t("baleproducts.allCategories")}</SelectItem>
              {categories.map((cat) => (
                <SelectItem key={cat.id} value={String(cat.id)}>
                  {cat.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        <Select
          value={filterSource === null ? "all" : "source:" + filterSource}
          onValueChange={(value) => {
            setFilterSource(value === "all" ? null : value.slice("source:".length));
            setSelectedIds(new Set());
          }}
        >
          <FilterTrigger
            label={t("baleproducts.source")}
            name="source"
            placeholder={t("baleproducts.allSources")}
            width="w-40"
          />
          <SelectContent>
            <SelectItem value="all">{t("baleproducts.allSources")}</SelectItem>
            <SelectItem value="source:">{t("baleproducts.unassignedSource")}</SelectItem>
            {sources.map((source) => (
              <SelectItem key={source.toLowerCase()} value={"source:" + source.toLowerCase()}>
                {source}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {distinctWeights.length > 0 && (
          <Select
            value={filterWeight === null ? "all" : filterWeight}
            onValueChange={(val) => {
              setFilterWeight(val === "all" ? null : val);
              setSelectedIds(new Set());
            }}
          >
            <FilterTrigger
              label={t("baleproducts.weight")}
              name="weight"
              placeholder={t("baleproducts.allWeights")}
              width="w-32"
            />
            <SelectContent>
              <SelectItem value="all">{t("baleproducts.allWeights")}</SelectItem>
              {distinctWeights.map((w) => (
                <SelectItem key={w} value={w}>
                  {tNode("baleproducts.kg2", { w })}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {(() => {
          const activeFilterCount =
            (showZeroPrice && !hideSellingPriceBP ? 1 : 0) +
            (showNoColor && noColorCount > 0 ? 1 : 0) +
            (showHidden && hiddenProducts && hiddenProducts.length > 0 ? 1 : 0);
          const hasAnyFilter = !hideSellingPriceBP || noColorCount > 0 || (hiddenProducts && hiddenProducts.length > 0);
          if (!hasAnyFilter) return null;
          const renderDropdownMenuTrigger = () => (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  size="sm"
                  variant={activeFilterCount > 0 ? "default" : "outline"}
                  className="h-9 rounded-xl shadow-sm"
                  data-testid="button-filters-dropdown"
                >
                  <AlertCircle className="h-3.5 w-3.5 me-1.5" />
                  {t("baleproducts.filters")}
                  {activeFilterCount > 0 && (
                    <Badge variant="secondary" className="ms-1.5 px-1.5 py-0 text-xs no-default-active-elevate">
                      {activeFilterCount}
                    </Badge>
                  )}
                  <ChevronDown className="h-3 w-3 ms-1" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuLabel className="text-xs text-muted-foreground">
                  {t("baleproducts.showInList")}
                </DropdownMenuLabel>
                {renderPriceMenu(hideSellingPriceBP, setShowZeroPrice, setSelectedIds, showZeroPrice)}
                {noColorCount > 0 && (
                  <DropdownMenuItem
                    onClick={() => {
                      setShowNoColor((v) => !v);
                      setSelectedIds(new Set());
                    }}
                    data-testid="menu-filter-no-color"
                    className="flex items-center justify-between"
                  >
                    <span className="flex items-center gap-2">
                      <Palette className="h-4 w-4 text-muted-foreground" />
                      {tNode("baleproducts.noColor", { noColorCount })}
                    </span>
                    {showNoColor && <span className="text-xs text-primary font-medium">{t("baleproducts.on")}</span>}
                  </DropdownMenuItem>
                )}
                {hiddenProducts && hiddenProducts.length > 0 && (
                  <DropdownMenuItem
                    onClick={() => {
                      setShowHidden(!showHidden);
                      setSelectedIds(new Set());
                    }}
                    data-testid="menu-filter-hidden"
                    className="flex items-center justify-between"
                  >
                    <span className="flex items-center gap-2">
                      <EyeOff className="h-4 w-4 text-muted-foreground" />
                      {tNode("baleproducts.hiddenProducts3", { count: hiddenProducts.length })}
                    </span>
                    {showHidden && <span className="text-xs text-primary font-medium">{t("baleproducts.on")}</span>}
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          );
          return renderDropdownMenuTrigger();
        })()}
      </div>
    </div>
  );
}

function ProductListToolbar({
  selectedIds,
  canChangeExistingRecords,
  selectedActiveIds,
  bulkToggleActiveMutation,
  selectedHiddenIds,
  setSelectedIds,
}: {
  selectedIds: Set<number>;
  canChangeExistingRecords: boolean;
  selectedActiveIds: number[];
  bulkToggleActiveMutation: UseMutationResult<unknown, ClientErrorLike, { ids: number[]; active: boolean }, unknown>;
  selectedHiddenIds: number[];
  setSelectedIds: Dispatch<SetStateAction<Set<number>>>;
}) {
  const { tNode, t } = useModuleTranslation(baleproductsCatalog);
  return (
    <div className="flex items-center gap-2 flex-wrap">
      <span className="flex items-center gap-2.5 text-base font-bold tracking-tight text-foreground dark:text-white">
        {tNode("baleproducts.productList", {
          span: (
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-warning-soft text-warning-soft-foreground">
              <Layers3 className="h-5 w-5" />
            </span>
          ),
        })}
      </span>
      {selectedIds.size > 0 && (
        <>
          <span className="text-xs text-muted-foreground border-s ps-2">
            {tNode("baleproducts.selected", { size: selectedIds.size })}
          </span>
          {canChangeExistingRecords && selectedActiveIds.length > 0 && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => bulkToggleActiveMutation.mutate({ ids: selectedActiveIds, active: false })}
              disabled={bulkToggleActiveMutation.isPending}
              data-testid="button-bulk-hide"
            >
              <EyeOff className="h-3.5 w-3.5 me-1" />
              {tNode("baleproducts.hide", { count: selectedActiveIds.length })}
            </Button>
          )}
          {canChangeExistingRecords && selectedHiddenIds.length > 0 && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => bulkToggleActiveMutation.mutate({ ids: selectedHiddenIds, active: true })}
              disabled={bulkToggleActiveMutation.isPending}
              data-testid="button-bulk-unhide"
            >
              <Eye className="h-3.5 w-3.5 me-1" />
              {tNode("baleproducts.unhide2", { count: selectedHiddenIds.length })}
            </Button>
          )}
          <Button
            aria-label={t("baleproducts.clear")}
            size="icon"
            variant="ghost"
            onClick={() => setSelectedIds(new Set())}
            data-testid="button-clear-selection"
          >
            <X className="h-4 w-4" />
          </Button>
        </>
      )}
    </div>
  );
}

function renderPriceMenu(
  hideSellingPriceBP: boolean,
  setShowZeroPrice: React.Dispatch<React.SetStateAction<boolean>>,
  setSelectedIds: React.Dispatch<React.SetStateAction<Set<number>>>,
  showZeroPrice: boolean
) {
  return (
    !hideSellingPriceBP && (
      <DropdownMenuItem
        onClick={() => {
          setShowZeroPrice((v) => !v);
          setSelectedIds(new Set());
        }}
        data-testid="menu-filter-unpriced"
        className="flex items-center justify-between"
      >
        <span className="flex items-center gap-2">
          <AlertCircle className="h-4 w-4 text-muted-foreground" />
          <BaleproductsMessage k="baleproducts.unpricedProducts" />
        </span>
        {showZeroPrice && (
          <span className="text-xs text-primary font-medium">
            <BaleproductsMessage k="baleproducts.on" />
          </span>
        )}
      </DropdownMenuItem>
    )
  );
}

function FilterTrigger(props: { label: string; name: string; placeholder: string; width: string }) {
  return (
    <SelectTrigger
      className={`h-9 ${props.width} rounded-xl border-border bg-white/90 text-sm shadow-sm dark:border-blue-300/20 dark:bg-card`}
      aria-label={props.label}
      data-testid={`select-filter-${props.name}`}
    >
      <SelectValue placeholder={props.placeholder} />
    </SelectTrigger>
  );
}
