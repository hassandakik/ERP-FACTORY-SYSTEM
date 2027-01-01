import { EyeOff, Eye } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { PhoneFilterRow } from "@/components/ui/phone-filter-row";
import { EmptyState } from "../components/EmptyState";
import { useBaleProductsView1State, type Model } from "./useBaleProductsView1State";
import { BaleProductsView1Section } from "./BaleProductsView1Section";
import { BaleProductsFlatTable } from "./BaleProductsFlatTable";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { baleproductsCatalog, baleproductsText, BaleproductsMessage } from "@/i18n/catalog/baleproducts";

export function BaleProductsView1(props: { model: Model; showColors: boolean }) {
  const { t } = useModuleTranslation(baleproductsCatalog);
  const {
    activeProducts,
    activeHeaders,
    bulkToggleActiveMutation,
    canChangeExistingRecords,
    canEditProducts,
    categories,
    categoryMap,
    colorUpdateMutation,
    designColors,
    distinctWeights,
    filterCategoryId,
    filterSource,
    sources,
    filterWeight,
    hiddenProducts,
    hiddenTotalCount,
    hiddenHeaders,
    hideAvgRate,
    hideSellingPriceBP,
    isLoading,
    mhd,
    noColorCount,
    openCreateDialog,
    searchQuery,
    selectedActiveIds,
    selectedHiddenIds,
    selectedIds,
    setEditingProduct,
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
    toggleSelectAll,
    toggleSelectId,
  } = useBaleProductsView1State(props);
  const renderBaleProductsGroupedTable = () =>
    isLoading ? (
      <div className="space-y-2">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
      </div>
    ) : activeProducts && activeProducts.length > 0 ? (
      <BaleProductsFlatTable
        activeProducts={activeProducts}
        headers={activeHeaders}
        selectedIds={selectedIds}
        toggleSelectAll={toggleSelectAll}
        hideAvgRate={hideAvgRate}
        hideSellingPriceBP={hideSellingPriceBP}
        mhd={mhd}
        toggleSelectId={toggleSelectId}
        showColors={props.showColors}
        designColors={designColors}
        colorUpdateMutation={colorUpdateMutation}
        canEditProducts={canEditProducts}
        categoryMap={categoryMap}
        setEditingProduct={setEditingProduct}
      />
    ) : (
      <EmptyState onCreateClick={openCreateDialog} />
    );
  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm dark:border-blue-400/20 dark:bg-card">
      {/* Toolbar */}
      <BaleProductsView1Section
        bulkToggleActiveMutation={bulkToggleActiveMutation}
        canChangeExistingRecords={canChangeExistingRecords}
        categories={categories}
        distinctWeights={distinctWeights}
        filterCategoryId={filterCategoryId}
        filterSource={filterSource}
        sources={sources}
        filterWeight={filterWeight}
        hiddenProducts={hiddenProducts}
        hideSellingPriceBP={hideSellingPriceBP}
        noColorCount={noColorCount}
        searchQuery={searchQuery}
        selectedActiveIds={selectedActiveIds}
        selectedHiddenIds={selectedHiddenIds}
        selectedIds={selectedIds}
        setFilterCategoryId={setFilterCategoryId}
        setFilterSource={setFilterSource}
        setFilterWeight={setFilterWeight}
        setSearchQuery={setSearchQuery}
        setSelectedIds={setSelectedIds}
        setShowHidden={setShowHidden}
        setShowNoColor={setShowNoColor}
        setShowZeroPrice={setShowZeroPrice}
        showHidden={showHidden}
        showNoColor={showNoColor}
        showZeroPrice={showZeroPrice}
      />
      <div>
        <PhoneFilterRow className="border-b p-2 md:hidden" data-testid="bale-products-active-mobile-filters">
          {activeHeaders.render("articleCode", "mobile")}
          {activeHeaders.render("name", "mobile")}
          {activeHeaders.render("nameAr", "mobile")}
          {activeHeaders.render("category", "mobile")}
          {activeHeaders.render("source", "mobile")}
          {activeHeaders.render("weight", "mobile")}
          {!hideAvgRate && activeHeaders.render("productionPrice", "mobile")}
          {!hideSellingPriceBP && activeHeaders.render("sellingPrice", "mobile")}
        </PhoneFilterRow>
        {activeHeaders.active && (
          <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2" role="status">
            {activeProducts.length === 0 && (
              <span className="text-sm text-muted-foreground">{t("baleproducts.noProductsMatch")}</span>
            )}
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => activeHeaders.clear()}
              data-testid="clear-active-bale-product-column-filters"
            >
              {t("baleproducts.clearAllColumn")}
            </Button>
          </div>
        )}
        {renderBaleProductsGroupedTable()}
        {showHidden && hiddenTotalCount > 0 && (
          <div className="border-t">
            <HiddenProductsSection hiddenProducts={hiddenProducts} />
            <PhoneFilterRow className="border-b p-2 md:hidden" data-testid="bale-products-hidden-mobile-filters">
              {hiddenHeaders.render("articleCode", "mobile")}
              {hiddenHeaders.render("name", "mobile")}
              {hiddenHeaders.render("category", "mobile")}
              {hiddenHeaders.render("source", "mobile")}
            </PhoneFilterRow>
            <Table
              mobileLayout="cards"
              wrapperClassName="max-h-(--workspace-table-max-height) overflow-auto rounded-none border-x-0 border-b-0 dark:border-blue-400/10"
              className="[&_td]:border-slate-200/70 dark:[&_td]:border-blue-200/10"
            >
              {renderSelectAll(hiddenProducts, selectedIds, toggleSelectAll, hiddenHeaders)}
              <TableBody>
                {hiddenProducts.map((product) => (
                  <TableRow
                    key={product.id}
                    className={selectedIds.has(product.id) ? "bg-blue-50/80 dark:bg-blue-500/15" : ""}
                    data-testid={`row-hidden-product-${product.id}`}
                  >
                    <TableCell onClick={(e) => e.stopPropagation()}>
                      <Checkbox
                        checked={selectedIds.has(product.id)}
                        onCheckedChange={() => toggleSelectId(product.id)}
                        aria-label={product.name}
                        data-testid={`checkbox-hidden-product-${product.id}`}
                      />
                    </TableCell>
                    <TableCell className="font-mono text-muted-foreground">{product.articleCode || "-"}</TableCell>
                    <TableCell className="text-muted-foreground">{product.name}</TableCell>
                    <TableCell className="text-muted-foreground">
                      {product.categoryId ? categoryMap.get(product.categoryId) || "-" : "-"}
                    </TableCell>
                    <TableCell className="text-muted-foreground">{product.source || "—"}</TableCell>
                    <TableCell>
                      {canChangeExistingRecords && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => bulkToggleActiveMutation.mutate({ ids: [product.id], active: true })}
                          disabled={bulkToggleActiveMutation.isPending}
                          data-testid={`button-unhide-product-${product.id}`}
                        >
                          <Eye className="h-4 w-4 me-1" />
                          {t("baleproducts.unhide")}
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </div>
    </section>
  );
}

function HiddenProductsSection({
  hiddenProducts,
}: {
  hiddenProducts: ReturnType<typeof useBaleProductsView1State>["hiddenProducts"];
}) {
  const { tNode } = useModuleTranslation(baleproductsCatalog);
  return (
    <div className="flex items-center gap-2 px-4 py-2.5 bg-muted/10">
      <EyeOff className="h-3.5 w-3.5 text-muted-foreground" />
      <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
        {tNode("baleproducts.hiddenProducts", { count: hiddenProducts.length })}
      </span>
    </div>
  );
}

function renderSelectAll(
  hiddenProducts: ReturnType<typeof useBaleProductsView1State>["hiddenProducts"],
  selectedIds: Set<number>,
  toggleSelectAll: (list: import("../../../../../shared/schema").FactoryBaleProduct[]) => void,
  hiddenHeaders: ReturnType<typeof useBaleProductsView1State>["hiddenHeaders"]
) {
  return (
    <TableHeader className="sticky top-0 z-30 bg-muted dark:bg-card">
      <TableRow className="border-b border-border bg-muted text-foreground hover:bg-muted dark:border-blue-300/20 dark:bg-card dark:text-blue-100 dark:hover:bg-card">
        <TableHead className="w-8">
          <Checkbox
            checked={hiddenProducts.length > 0 && hiddenProducts.every((p) => selectedIds.has(p.id))}
            onCheckedChange={() => toggleSelectAll(hiddenProducts)}
            aria-label={baleproductsText("baleproducts.selectAll")}
            data-testid="checkbox-select-all-hidden"
          />
        </TableHead>
        <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
          <span className="flex items-center gap-1">{hiddenHeaders.render("articleCode", "desktop")}</span>
        </TableHead>
        <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
          <span className="flex items-center gap-1">{hiddenHeaders.render("name", "desktop")}</span>
        </TableHead>
        <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
          <span className="flex items-center gap-1">{hiddenHeaders.render("category", "desktop")}</span>
        </TableHead>
        <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
          <span className="flex items-center gap-1">{hiddenHeaders.render("source", "desktop")}</span>
        </TableHead>
        <TableHead className="w-[100px]">
          <span className="sr-only">
            <BaleproductsMessage k="baleproducts.actions" />
          </span>
        </TableHead>
      </TableRow>
    </TableHeader>
  );
}
