import { EyeOff, Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { PhoneFilterRow } from "@/components/ui/phone-filter-row";
import { EmptyState } from "../components/EmptyState";
import { hiddenBaleProductColumns } from "../baleProductColumnHeaders";
import { productHeading, productSelectColumn } from "./baleProductTableColumns";
import { useBaleProductsView1State, type Model } from "./useBaleProductsView1State";
import { BaleProductsView1Section } from "./BaleProductsView1Section";
import { BaleProductsFlatTable } from "./BaleProductsFlatTable";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { baleproductsCatalog } from "@/i18n/catalog/baleproducts";
import { DataTable } from "@/components/ui/data-table";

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
    <section className="overflow-hidden rounded-2xl border border-border/90 bg-white shadow-sm dark:bg-card">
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
            <HiddenProductsTable
              products={hiddenProducts}
              headers={hiddenHeaders}
              {...{
                bulkToggleActiveMutation,
                canChangeExistingRecords,
                categoryMap,
                selectedIds,
                toggleSelectAll,
                toggleSelectId,
              }}
            />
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

type ViewState = ReturnType<typeof useBaleProductsView1State>;

function HiddenProductsTable({
  products,
  headers,
  bulkToggleActiveMutation,
  canChangeExistingRecords,
  categoryMap,
  selectedIds,
  toggleSelectAll,
  toggleSelectId,
}: Pick<
  ViewState,
  | "bulkToggleActiveMutation"
  | "canChangeExistingRecords"
  | "categoryMap"
  | "selectedIds"
  | "toggleSelectAll"
  | "toggleSelectId"
> & { products: ViewState["hiddenProducts"]; headers: ViewState["hiddenHeaders"] }) {
  const { t } = useModuleTranslation(baleproductsCatalog);
  const heading = (field: keyof typeof hiddenBaleProductColumns.labels) => ({
    ...productHeading(field, hiddenBaleProductColumns.labels[field], headers.render(field, "desktop")),
    className: "text-muted-foreground",
  });
  return (
    <DataTable
      rows={products}
      rowKey={(product) => product.id}
      maxHeight="var(--workspace-table-max-height)"
      wrapperClassName="rounded-none border-x-0 border-b-0 dark:border-brand/10"
      cardsClassName="p-3"
      className="[&_td]:border-border/70"
      rowProps={(product) => ({
        className: selectedIds.has(product.id) ? "bg-brand-soft/80" : "",
        "data-testid": `row-hidden-product-${product.id}`,
      })}
      columns={[
        productSelectColumn({
          products,
          selectedIds,
          toggleSelectAll,
          toggleSelectId,
          allTestId: "checkbox-select-all-hidden",
          rowTestId: "checkbox-hidden-product",
        }),
        {
          ...heading("articleCode"),
          className: "font-mono text-muted-foreground",
          cell: (product) => product.articleCode || "-",
        },
        { ...heading("name"), phone: "title", cell: (product) => product.name },
        {
          ...heading("category"),
          cell: (product) => (product.categoryId && categoryMap.get(product.categoryId)) || "-",
        },
        { ...heading("source"), cell: (product) => product.source || "—" },
        {
          id: "actions",
          header: "",
          label: t("baleproducts.actions"),
          width: "100px",
          phone: "actions",
          cell: (product) => {
            if (!canChangeExistingRecords) return null;
            return <UnhideProductButton bulkToggleActiveMutation={bulkToggleActiveMutation} product={product} />;
          },
        },
      ]}
    />
  );
}

function UnhideProductButton({
  bulkToggleActiveMutation,
  product,
}: {
  bulkToggleActiveMutation: ViewState["bulkToggleActiveMutation"];
  product: ViewState["hiddenProducts"][number];
}) {
  const { t } = useModuleTranslation(baleproductsCatalog);
  return (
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
  );
}
