import { useId } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Brand, Location, RetailProduct } from "./retailInventoryTypes";
import { useProductEditorState } from "./useProductEditorState";
import { ProductImagesField } from "./ProductImagesField";
import { ProductEditorSection } from "./ProductEditorSection";
import { RetailProductBrandPicker } from "./RetailProductBrandPicker";

export function ProductEditor(props: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  product?: RetailProduct | null;
  brands: Brand[];
  locations: Location[];
}) {
  const {
    brands,
    createBrandMutation,
    draft,
    hideInitialStock,
    isCreateOnly,
    locations,
    onOpenChange,
    open,
    product,
    saveMutation,
    setDraft,
    setUnlockedBarcodes,
    unlockedBarcodes,
    updateVariant,
    uploadImages,
    uploadVariantImages,
    uploadingImages,
    uploadingVariantIndex,
  } = useProductEditorState(props);
  const fieldId = useId();
  const saveDisabled = saveMutation.isPending || createBrandMutation.isPending || uploadingImages || uploadingVariantIndex !== null;
  const submitProduct = () => {
    if (!saveDisabled) saveMutation.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-w-5xl max-h-[92vh] overflow-y-auto"
        onKeyDown={(event) => {
          if (event.defaultPrevented || event.nativeEvent.isComposing || event.key !== "Enter" || !event.ctrlKey) return;
          event.preventDefault();
          event.stopPropagation();
          if (!event.repeat) submitProduct();
        }}
      >
        <DialogHeader>
          <DialogTitle>{product ? `Edit ${product.name}` : "Add Retail Product"}</DialogTitle>
        </DialogHeader>

        <div className="grid gap-4 md:grid-cols-2">
          {product && (
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor={`${fieldId}-name`}>Item name *</Label>
              <Input id={`${fieldId}-name`} value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
            </div>
          )}

          <RetailProductBrandPicker brands={brands} value={draft.brandId} canCreate={!isCreateOnly}
            pending={createBrandMutation.isPending} createBrand={createBrandMutation.mutateAsync}
            selectBrand={(brandId) => setDraft((current) => ({ ...current, brandId }))} />

          <div className="space-y-2">
            <Label htmlFor={`${fieldId}-category`}>Category</Label>
            <Input
              id={`${fieldId}-category`}
              value={draft.category}
              onChange={(e) => setDraft({ ...draft, category: e.target.value })}
            />
          </div>

          <ProductImagesField
            draft={draft}
            setDraft={setDraft}
            uploadImages={uploadImages}
            uploadingImages={uploadingImages}
          />
        </div>

        <ProductEditorSection
          draft={draft}
          hideInitialStock={hideInitialStock}
          locations={locations}
          setDraft={setDraft}
          setUnlockedBarcodes={setUnlockedBarcodes}
          unlockedBarcodes={unlockedBarcodes}
          updateVariant={updateVariant}
          uploadVariantImages={uploadVariantImages}
          uploadingVariantIndex={uploadingVariantIndex}
        />

        <div className="flex justify-end gap-2 border-t pt-4">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            onClick={submitProduct}
            disabled={saveDisabled}
            aria-keyshortcuts="Control+Enter"
            title="Save product (Ctrl+Enter)"
          >
            {saveMutation.isPending ? "Saving…" : "Save product"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
