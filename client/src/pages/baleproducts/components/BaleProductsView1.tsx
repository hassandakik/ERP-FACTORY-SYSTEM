import { EyeOff, Eye } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "../components/EmptyState";
import { useBaleProductsView1State, type Model } from "./useBaleProductsView1State";
import { BaleProductsView1Section } from "./BaleProductsView1Section";
import { BaleProductsGroupedTable } from "./BaleProductsGroupedTable";
import { BaleProductsFlatTable } from "./BaleProductsFlatTable";

export function BaleProductsView1(props: { model: Model; showColors: boolean }) {
  const {
    activeProducts,
    bulkToggleActiveMutation,
    canChangeExistingRecords,
    canEditProducts,
    categories,
    categoryMap,
    colorUpdateMutation,
    condensedView,
    designColors,
    distinctWeights,
    expandedGroups,
    filterCategoryId,
    filterSource,
    sources,
    filterWeight,
    groupedProducts,
    hiddenProducts,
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
    toggleGroup,
    toggleSelectAll,
    toggleSelectId,
  } = useBaleProductsView1State(props);
  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm dark:border-blue-400/20 dark:bg-[#111c2e]">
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
        {isLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : condensedView ? (
          groupedProducts.length > 0 ? (
            <BaleProductsGroupedTable
              hideAvgRate={hideAvgRate}
              hideSellingPriceBP={hideSellingPriceBP}
              mhd={mhd}
              groupedProducts={groupedProducts}
              toggleGroup={toggleGroup}
              selectedIds={selectedIds}
              toggleSelectAll={toggleSelectAll}
              expandedGroups={expandedGroups}
              categoryMap={categoryMap}
              toggleSelectId={toggleSelectId}
              canEditProducts={canEditProducts}
              setEditingProduct={setEditingProduct}
            />
          ) : (
            <EmptyState onCreateClick={openCreateDialog} />
          )
        ) : activeProducts && activeProducts.length > 0 ? (
          <BaleProductsFlatTable
            activeProducts={activeProducts}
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
        )}

        {showHidden && hiddenProducts && hiddenProducts.length > 0 && (
          <div className="border-t">
            <div className="flex items-center gap-2 px-4 py-2.5 bg-muted/10">
              <EyeOff className="h-3.5 w-3.5 text-muted-foreground" />
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                Hidden Products ({hiddenProducts.length})
              </span>
            </div>
            <Table
              mobileLayout="cards"
              wrapperClassName="max-h-[400px] overflow-auto rounded-none border-x-0 border-b-0 dark:border-blue-400/10"
              className="[&_td]:border-slate-200/70 dark:[&_td]:border-blue-200/10"
            >
              <TableHeader className="sticky top-0 z-30 bg-slate-100 dark:bg-[#1b2c4d]">
                <TableRow className="border-b border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-100 dark:border-blue-300/20 dark:bg-[#1b2c4d] dark:text-blue-100 dark:hover:bg-[#1b2c4d]">
                  <TableHead className="w-8">
                    <Checkbox
                      checked={hiddenProducts.length > 0 && hiddenProducts.every((p) => selectedIds.has(p.id))}
                      onCheckedChange={() => toggleSelectAll(hiddenProducts)}
                      aria-label="Select all"
                      data-testid="checkbox-select-all-hidden"
                    />
                  </TableHead>
                  <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                    Article Code
                  </TableHead>
                  <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                    Name
                  </TableHead>
                  <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                    Category
                  </TableHead>
                  <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Source</TableHead>
                  <TableHead className="w-[100px]"></TableHead>
                </TableRow>
              </TableHeader>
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
                          <Eye className="h-4 w-4 mr-1" />
                          Unhide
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
