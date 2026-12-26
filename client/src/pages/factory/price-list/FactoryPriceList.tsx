import { SearchField } from "@/components/ui/search-field";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tag, RefreshCw, AlertCircle, Download, Upload } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { useFactoryPriceListState } from "./useFactoryPriceListState";
import { EmptyState, ErrorState } from "@/components/ui/page-state";
import { FactoryPriceListTable } from "./FactoryPriceListTable";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

export default function FactoryPriceList() {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const {
    refetchProducts,
    productsError,
    categories,
    categoryFilter,
    categoryMap,
    downloadTemplate,
    editingCell,
    fileInputRef,
    filteredProducts,
    handleKeyDown,
    handleSave,
    handleStartEdit,
    handleUpload,
    inputRef,
    isLoading,
    isUploading,
    mhd,
    products,
    recordChanges,
    search,
    setCategoryFilter,
    setEditingCell,
    setSearch,
    setShowZeroOnly,
    showZeroOnly,
    totalActive,
    updatePriceMutation,
    updatedCount,
  } = useFactoryPriceListState();

  return (
    <div className="flex flex-col h-full p-3 sm:p-6 space-y-4 sm:space-y-6">
      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx,.xls"
        className="hidden"
        onChange={voidAsync(handleUpload)}
        aria-label={t("factory-sales.uploadSellingPriceSpreadsheet")}
        data-testid="input-price-upload-file"
      />

      <PriceListActions
        updatedCount={updatedCount}
        totalActive={totalActive}
        downloadTemplate={downloadTemplate}
        isLoading={isLoading}
        products={products}
        recordChanges={recordChanges}
        fileInputRef={fileInputRef}
        isUploading={isUploading}
      />

      <div className="flex items-center gap-2 flex-wrap">
        <SearchField
          value={search}
          onValueChange={setSearch}
          placeholder={t("factory-sales.search2")}
          wrapperClassName="flex-1 min-w-[160px]"
          data-testid="input-search"
        />
        <Select value={categoryFilter} onValueChange={setCategoryFilter}>
          <SelectTrigger
            className="w-[150px] sm:w-[180px]"
            data-testid="select-category-filter"
            aria-label={t("factory-sales.filterByCategory")}
          >
            <SelectValue placeholder={t("factory-sales.allCategories")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("factory-sales.allCategories")}</SelectItem>
            {categories.map((c) => (
              <SelectItem key={c.id} value={String(c.id)}>
                {c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          variant={showZeroOnly ? "default" : "outline"}
          onClick={() => setShowZeroOnly((v) => !v)}
          className="gap-2 whitespace-nowrap"
          data-testid="button-show-zero-price-only"
        >
          <AlertCircle className="h-4 w-4" />
          <span className="hidden sm:inline">
            {showZeroOnly ? t("factory-sales.showingUnpriced") : t("factory-sales.showUnpriced")}
          </span>
          <span className="sm:hidden">{t("factory-sales.unpriced")}</span>
        </Button>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Tag className="h-4 w-4" />
            {t("factory-sales.productPrices")}
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-4 space-y-2">
              {[1, 2, 3, 4, 5].map((i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : productsError && products.length === 0 ? (
            <ErrorState
              onAction={() => void refetchProducts()}
              actionLabel={t("factory-sales.tryAgain2")}
              className="rounded-none border-0"
            />
          ) : filteredProducts.length > 0 ? (
            <FactoryPriceListTable
              categoryMap={categoryMap}
              editingCell={editingCell}
              filteredProducts={filteredProducts}
              handleKeyDown={handleKeyDown}
              handleSave={handleSave}
              handleStartEdit={handleStartEdit}
              inputRef={inputRef}
              mhd={mhd}
              recordChanges={recordChanges}
              setEditingCell={setEditingCell}
              updatePriceMutation={updatePriceMutation}
            />
          ) : (
            <EmptyState
              icon={Tag}
              title={t("factory-sales.noProductsFound")}
              description={
                showZeroOnly
                  ? t("factory-sales.allProductsHaveA")
                  : search || categoryFilter !== "all"
                    ? t("factory-sales.tryAdjustingYourFilters")
                    : t("factory-sales.addBaleProductsTo")
              }
              className="rounded-none border-0"
            />
          )}
        </CardContent>
      </Card>

      <HowPricesWorkSection />
    </div>
  );
}

function HowPricesWorkSection() {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <div className="rounded-md bg-muted/50 border p-4 text-sm text-muted-foreground space-y-1">
      <p className="font-medium text-foreground">{t("factory-sales.howPricesWork")}</p>
      <p>{t("factory-sales.sellingPricesSetHere")}</p>
      <p>{t("factory-sales.onEachProformaLine")}</p>
    </div>
  );
}

function PriceListActions({
  updatedCount,
  totalActive,
  downloadTemplate,
  isLoading,
  products,
  recordChanges,
  fileInputRef,
  isUploading,
}: Pick<
  ReturnType<typeof useFactoryPriceListState>,
  | "updatedCount"
  | "totalActive"
  | "downloadTemplate"
  | "isLoading"
  | "products"
  | "recordChanges"
  | "fileInputRef"
  | "isUploading"
>) {
  const { t, tNode } = useModuleTranslation(factorySalesCatalog);
  return (
    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 flex-wrap">
      <div>
        <PageHeader title={t("factory-sales.factoryPriceList")} subtitle={t("factory-sales.setSellingPricesFor")} />
      </div>
      <div className="flex items-center gap-2 flex-wrap">
        <Badge variant="secondary" data-testid="text-price-coverage">
          {tNode("factory-sales.priced", { updatedCount, totalActive })}
        </Badge>
        <Button
          variant="outline"
          onClick={voidAsync(downloadTemplate)}
          disabled={isLoading || products.length === 0}
          className="gap-2"
          data-testid="button-download-price-template"
        >
          <Download className="h-4 w-4" />
          <span className="hidden sm:inline">{t("factory-sales.downloadTemplate2")}</span>
          <span className="sm:hidden">{t("factory-sales.template")}</span>
        </Button>
        {recordChanges.allowed && (
          <Button
            variant="outline"
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploading}
            className="gap-2"
            data-testid="button-upload-price-excel"
          >
            {isUploading ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
            <span className="hidden sm:inline">
              {isUploading ? t("factory-sales.uploading") : t("factory-sales.uploadPrices")}
            </span>
            <span className="sm:hidden">{isUploading ? "…" : t("factory-sales.upload")}</span>
          </Button>
        )}
      </div>
    </div>
  );
}
