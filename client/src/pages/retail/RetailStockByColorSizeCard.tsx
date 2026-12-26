// Extracted from ./RetailInventory.tsx
import { Pencil } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ProductEditor } from "./RetailProductEditor";
import { ProductImageGallery } from "./RetailProductImage";
import { RetailCatalogList } from "./RetailCatalogList";
import type { RetailProduct } from "@/pages/retail/retailInventoryTypes";
import type { ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { RetailCatalogFilters } from "@/pages/retail/RetailCatalogList";
import type { RetailVariantAction } from "@/pages/retail/RetailCatalogList";
import type { RetailVariant } from "@/pages/retail/retailInventoryTypes";
import type { useRetailInventoryState } from "./useRetailInventoryState";
import type { Brand } from "@/pages/retail/retailInventoryTypes";
import type { Location } from "@/pages/retail/retailInventoryTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";
import { voidAsync } from "@/lib/voidAsync";

export function RetailStockByColorSizeCard({
  detailProduct,
  recordChanges,
  setEditingProduct,
  setEditorOpen,
  catalogFilters,
  selected,
  toggleVariant,
  toggleVariants,
  openEditor,
  setProductActive,
  handleVariantAction,
  bulkBar,
  actionDialogs,
  editorOpen,
  editingProduct,
  brands,
  locations,
}: {
  detailProduct: RetailProduct;
  recordChanges: ExistingRecordChangeAccess;
  setEditingProduct: Dispatch<SetStateAction<RetailProduct | null>>;
  setEditorOpen: Dispatch<SetStateAction<boolean>>;
  catalogFilters: RetailCatalogFilters;
  selected: Set<number>;
  toggleVariant: (variantId: number) => void;
  toggleVariants: (variantIds: number[], select: boolean) => void;
  openEditor: (product: RetailProduct) => void;
  setProductActive: (product: RetailProduct, active: boolean) => Promise<void>;
  handleVariantAction: (action: RetailVariantAction, product: RetailProduct, variant: RetailVariant) => Promise<void>;
  bulkBar: ReturnType<typeof useRetailInventoryState>["bulkBar"];
  actionDialogs: ReturnType<typeof useRetailInventoryState>["actionDialogs"];
  editorOpen: boolean;
  editingProduct: RetailProduct | null;
  brands: Brand[];
  locations: Location[];
}) {
  const { t } = useModuleTranslation(retailCatalog);

  return (
    <div className="w-full min-w-0 max-w-full space-y-5 p-4 pb-24 md:p-6 md:pb-24">
      <PageHeader
        title={detailProduct.name}
        meta={
          <span>
            {detailProduct.brand.name}
            {detailProduct.category ? ` · ${detailProduct.category}` : ""}
          </span>
        }
        backTarget="/retail/inventory"
      >
        <Button
          onClick={() => {
            if (!recordChanges.allowed) return;
            setEditingProduct(detailProduct);
            setEditorOpen(true);
          }}
          disabled={!recordChanges.allowed}
          title={recordChanges.reason ?? undefined}
          aria-label={recordChanges.reason ?? t("retail.editProduct")}
        >
          <Pencil className="me-2 h-4 w-4" /> {t("retail.retailStockByColorSizeCard.editProduct")}
        </Button>
      </PageHeader>

      <ProductImageGallery
        product={detailProduct}
        className="max-w-full"
        imageClassName="h-36 w-36 rounded-lg border sm:h-44 sm:w-44"
      />

      <Card>
        <CardHeader>
          <CardTitle>{t("retail.retailStockByColorSizeCard.stockByColorAndSize")}</CardTitle>
        </CardHeader>
        <CardContent>
          <RetailCatalogList
            products={[detailProduct]}
            filters={{
              ...catalogFilters,
              locationId: "",
              color: "",
              size: "",
              stockStatus: "all",
              showArchived: true,
              photoStatus: "all",
              search: "",
            }}
            selected={selected}
            onToggle={toggleVariant}
            onToggleProduct={toggleVariants}
            onOpenProduct={() => undefined}
            onEdit={openEditor}
            onArchiveProduct={(product, active) => void setProductActive(product, active)}
            onVariantAction={voidAsync(handleVariantAction)}
            changeDisabledReason={recordChanges.reason}
          />
        </CardContent>
      </Card>
      {bulkBar}
      {actionDialogs}

      <ProductEditor
        open={editorOpen}
        onOpenChange={setEditorOpen}
        product={editingProduct}
        brands={brands}
        locations={locations}
      />
    </div>
  );
}
