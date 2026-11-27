import { ArrowLeft, Boxes, ChevronRight, MapPin, Plus, Upload } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent } from "@/components/ui/card";
import { RetailSupplierImportDialog } from "./RetailSupplierImportDialog";
import { ProductEditor } from "./RetailProductEditor";
import { useRetailInventoryState } from "./useRetailInventoryState";
import { RetailInventorySection, RetailInventorySection2, RetailInventorySection3, RetailInventorySection4 } from "./RetailInventorySection";
import { RetailStockByColorSizeCard } from "./RetailStockByColorSizeCard";
import { RetailInventoryCategoryBrands } from "./RetailInventoryCategoryBrands";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { visibleVariants } from "./RetailCatalogList";
import type { RetailPhotoStatus } from "./retailInventoryTypes";

export default function RetailInventory() {
  const {
    actionDialogs,
    brands,
    bulkBar,
    bulkSelecting,
    catalogFailed,
    catalogFilters,
    catalogPage,
    categoryKey,
    color,
    colors,
    detailFailed,
    detailMatch,
    detailProduct,
    editingProduct,
    editorOpen,
    expandedBrandKey,
    handleVariantAction,
    isLoading,
    locationId,
    locations,
    locationsLoading,
    navigate,
    navigationData,
    navigationFailed,
    navigationLoading,
    openEditor,
    page,
    photoStatus,
    products,
    recordChanges,
    retailEnabled,
    search,
    selectAllMatching,
    selected,
    selectedCategory,
    selectedLocation,
    setCategoryKey,
    setColor,
    setEditingProduct,
    setEditorOpen,
    setExpandedBrandKey,
    setLocationId,
    setPage,
    setPhotoStatus,
    setProductActive,
    setSearch,
    setSelected,
    setShowArchived,
    setSize,
    setStockStatus,
    setSupplierImportOpen,
    setViewAll,
    showArchived,
    size,
    sizes,
    stockStatus,
    supplierImportOpen,
    toggleVariant,
    toggleVariants,
    viewAll,
  } = useRetailInventoryState();

  if (!retailEnabled) {
    return (
      <div className="p-6">
        <Card>
          <CardContent className="p-6">
            Retail inventory is only available when a Retail / Variant Inventory company is selected.
          </CardContent>
        </Card>
      </div>
    );
  }

  if (detailMatch) {
    if (!detailProduct) {
      return (
        <div className="space-y-3 p-6 text-sm text-muted-foreground">
          <p data-i18n-ui>{detailFailed ? "Retail product not found" : "Loading product…"}</p>
          {detailFailed && (
            <Button variant="outline" onClick={() => navigate("/retail/inventory")}>
              <ArrowLeft className="mr-2 h-4 w-4" /> Inventory
            </Button>
          )}
        </div>
      );
    }
    return (
      <RetailStockByColorSizeCard
        detailProduct={detailProduct}
        recordChanges={recordChanges}
        setEditingProduct={setEditingProduct}
        setEditorOpen={setEditorOpen}
        catalogFilters={catalogFilters}
        selected={selected}
        toggleVariant={toggleVariant}
        toggleVariants={toggleVariants}
        openEditor={openEditor}
        setProductActive={setProductActive}
        handleVariantAction={handleVariantAction}
        bulkBar={bulkBar}
        actionDialogs={actionDialogs}
        editorOpen={editorOpen}
        editingProduct={editingProduct}
        brands={brands}
        locations={locations}
      />
    );
  }

  return (
    <div className="mx-auto max-w-[1700px] space-y-6 p-4 pb-24 md:p-6 md:pb-24">
      <PageHeader
        title={viewAll ? "All Retail Products" : "Retail Inventory"}
        subtitle="Browse and manage retail products, variants, and stock."
        icon={<Boxes className="h-6 w-6" />}
      >
        <Button
          variant="outline"
          onClick={() => {
            setViewAll(!viewAll);
            setCategoryKey(null);
            setExpandedBrandKey(null);
            setPhotoStatus("all");
            setSelected(new Set());
            setPage(1);
          }}
        >
          {viewAll ? <ArrowLeft className="mr-2 h-4 w-4" /> : <Boxes className="mr-2 h-4 w-4" />}
          {viewAll ? "Browse categories" : "View All"}
        </Button>
        {/* Create Only cannot import stock; View Only sees it disabled. */}
        {!recordChanges.isCreateOnly && (
          <Button
            onClick={() => setSupplierImportOpen(true)}
            disabled={!recordChanges.allowed}
            title={recordChanges.reason ?? undefined}
          >
            <Upload className="mr-2 h-4 w-4" /> Supplier Stock Import
          </Button>
        )}
        <Button
          variant="outline"
          onClick={() => {
            setEditingProduct(null);
            setEditorOpen(true);
          }}
        >
          <Plus className="mr-2 h-4 w-4" /> Add Product
        </Button>
      </PageHeader>

      <RetailInventorySection4
        color={color}
        colors={colors}
        search={search}
        setColor={setColor}
        setSearch={setSearch}
        setSize={setSize}
        setStockStatus={setStockStatus}
        size={size}
        sizes={sizes}
        stockStatus={stockStatus}
      />
      <label className="flex items-center gap-2 text-sm text-muted-foreground">
        <Checkbox checked={showArchived} onCheckedChange={(value) => setShowArchived(value === true)} />
        <span>Show archived items</span>
      </label>

      <nav
        aria-label="Retail inventory breadcrumbs"
        className="flex flex-wrap items-center gap-1 rounded-xl border border-border/70 bg-card/70 p-2 shadow-sm"
      >
        <Button
          variant={!locationId ? "secondary" : "ghost"}
          size="sm"
          onClick={() => {
            setLocationId("");
            setViewAll(false);
            setCategoryKey(null);
            setExpandedBrandKey(null);
            setSelected(new Set());
          }}
        >
          <MapPin className="mr-1 h-4 w-4" /> Locations
        </Button>
        {locationId && (
          <>
            <ChevronRight className="h-4 w-4 text-muted-foreground" />
            <Button
              variant={!categoryKey ? "secondary" : "ghost"}
              size="sm"
              onClick={() => {
                setViewAll(false);
                setCategoryKey(null);
                setExpandedBrandKey(null);
                setSelected(new Set());
              }}
              data-no-translate
            >
              {selectedLocation?.name ?? "Location"}
            </Button>
          </>
        )}
        {categoryKey && (
          <>
            <ChevronRight className="h-4 w-4 text-muted-foreground" />
            <span className="px-2 text-sm font-semibold" data-no-translate>
              {selectedCategory?.name ?? (categoryKey === "__uncategorized__" ? "Uncategorized" : categoryKey)}
            </span>
          </>
        )}
      </nav>

      {viewAll ? (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-card p-3">
            <Select value={photoStatus} onValueChange={(value) => setPhotoStatus(value as RetailPhotoStatus)}>
              <SelectTrigger className="w-full sm:w-48" aria-label="Filter by photo">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All photos</SelectItem>
                <SelectItem value="with">With photo</SelectItem>
                <SelectItem value="without">No photo</SelectItem>
              </SelectContent>
            </Select>
            <Button
              variant="outline"
              disabled={isLoading || catalogFailed || bulkSelecting || !products.length}
              onClick={() => toggleVariants(products.flatMap((product) => visibleVariants(product, catalogFilters).map((variant) => variant.id)), true)}
            >
              Select current page
            </Button>
            <Button
              variant="outline"
              disabled={isLoading || catalogFailed || bulkSelecting || !products.length}
              onClick={() => void selectAllMatching()}
            >
              {bulkSelecting ? "Selecting…" : "Select all matching"}
            </Button>
            <span className="text-sm text-muted-foreground">{selected.size} variants selected · Up to 500 per print job</span>
          </div>
          <RetailInventorySection
            catalogFailed={catalogFailed}
            catalogFilters={catalogFilters}
            catalogPage={catalogPage}
            handleVariantAction={handleVariantAction}
            isLoading={isLoading}
            navigate={navigate}
            openEditor={openEditor}
            page={page}
            products={products}
            recordChanges={recordChanges}
            selected={selected}
            setPage={setPage}
            setProductActive={setProductActive}
            toggleVariant={toggleVariant}
            toggleVariants={toggleVariants}
            showBrandHeadings
          />
        </section>
      ) : !locationId ? (
        <RetailInventorySection3
          locations={locations}
          locationsLoading={locationsLoading}
          setCategoryKey={setCategoryKey}
          setExpandedBrandKey={setExpandedBrandKey}
          setLocationId={setLocationId}
          setSelected={setSelected}
        />
      ) : navigationLoading ? (
        <p className="p-6 text-sm text-muted-foreground">Loading inventory groups…</p>
      ) : navigationFailed ? (
        <p className="rounded-lg border p-6 text-sm text-destructive">
          Could not load inventory categories. Try again.
        </p>
      ) : !categoryKey ? (
        <RetailInventorySection2
          navigationData={navigationData}
          selectedLocation={selectedLocation}
          setCategoryKey={setCategoryKey}
          setExpandedBrandKey={setExpandedBrandKey}
          setSelected={setSelected}
        />
      ) : (
        <RetailInventoryCategoryBrands
          selectedCategory={selectedCategory}
          categoryKey={categoryKey}
          expandedBrandKey={expandedBrandKey}
          setExpandedBrandKey={setExpandedBrandKey}
          setPage={setPage}
          setSelected={setSelected}
          catalogFailed={catalogFailed}
          catalogFilters={catalogFilters}
          catalogPage={catalogPage}
          handleVariantAction={handleVariantAction}
          isLoading={isLoading}
          navigate={navigate}
          openEditor={openEditor}
          page={page}
          products={products}
          recordChanges={recordChanges}
          selected={selected}
          setProductActive={setProductActive}
          toggleVariant={toggleVariant}
          toggleVariants={toggleVariants}
        />
      )}

      <ProductEditor
        open={editorOpen}
        onOpenChange={setEditorOpen}
        product={editingProduct}
        brands={brands}
        locations={locations}
      />
      <RetailSupplierImportDialog open={supplierImportOpen} onOpenChange={setSupplierImportOpen} />
      {bulkBar}
      {actionDialogs}
    </div>
  );
}
