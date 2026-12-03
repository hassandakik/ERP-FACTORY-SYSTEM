import { useState } from "react";
import { ArrowLeft, Boxes, Plus, RefreshCw, Upload } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { RetailSupplierImportDialog } from "./RetailSupplierImportDialog";
import { ProductEditor } from "./RetailProductEditor";
import { useRetailInventoryState } from "./useRetailInventoryState";
import { RetailStockByColorSizeCard } from "./RetailStockByColorSizeCard";
import { RetailInventoryOverview } from "./RetailInventoryOverview";
import { RetailInventoryFilters } from "./RetailInventoryFilters";
import { RetailInventoryCatalog } from "./RetailInventoryCatalog";
import { RetailSackHistoryButton } from "./RetailSackHistoryButton";
import { RetailSackManagementButton } from "./RetailSackManagement";

export default function RetailInventory() {
  const state = useRetailInventoryState();
  const [view, setView] = useState<"grid" | "table">("grid");
  const {
    actionDialogs,
    brands,
    bulkBar,
    catalogFilters,
    detailFailed,
    detailMatch,
    detailProduct,
    editingProduct,
    editorOpen,
    handleVariantAction,
    locations,
    navigate,
    openEditor,
    recordChanges,
    retailEnabled,
    selected,
    setEditingProduct,
    setEditorOpen,
    setProductActive,
    setSupplierImportOpen,
    supplierImportOpen,
    toggleVariant,
    toggleVariants,
  } = state;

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
    <div className="mx-auto min-w-0 max-w-[1700px] space-y-4 p-3 pb-28 sm:p-5 sm:pb-28 md:p-6 md:pb-28">
      <PageHeader
        title="Retail Inventory"
        subtitle="Manage products, variants and stock across every location."
        icon={<Boxes className="h-6 w-6" />}
      >
        <Button variant="outline" className="h-11 gap-2" onClick={state.refreshInventory}>
          <RefreshCw className="h-4 w-4" /> Refresh
        </Button>
        {recordChanges.allowed && <RetailSackManagementButton key={state.companyKey} companyId={state.companyKey} />}
        {!recordChanges.isCreateOnly && <RetailSackHistoryButton key={state.companyKey} companyId={state.companyKey} />}
        {!recordChanges.isCreateOnly && (
          <Button variant="outline" className="h-11 gap-2" onClick={() => setSupplierImportOpen(true)}
            disabled={!recordChanges.allowed} title={recordChanges.reason ?? undefined}>
            <Upload className="h-4 w-4" /> Supplier Stock Import
          </Button>
        )}
        <Button className="h-11 gap-2" onClick={() => {
          setEditingProduct(null);
          setEditorOpen(true);
        }}>
          <Plus className="h-4 w-4" /> Add Product
        </Button>
      </PageHeader>
      <RetailInventoryOverview
        overview={state.overview}
        locations={locations}
        locationId={state.locationId}
        onLocation={(id) => { state.setPage(1); state.setLocationId(id); }}
        loading={state.overviewLoading}
        failed={state.overviewFailed}
      />
      <RetailInventoryFilters state={state} view={view} onView={setView} />
      <RetailInventoryCatalog state={state} view={view} />
      <ProductEditor open={editorOpen} onOpenChange={setEditorOpen} product={editingProduct} brands={brands} locations={locations} />
      <RetailSupplierImportDialog open={supplierImportOpen} onOpenChange={setSupplierImportOpen} />
      {bulkBar}
      {actionDialogs}
    </div>
  );
}
