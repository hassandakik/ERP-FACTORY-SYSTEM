import { useId } from "react";
import { Package, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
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
        className="max-w-5xl gap-0 overflow-y-auto sm:max-w-5xl"
        onKeyDown={(event) => {
          if (event.defaultPrevented || event.nativeEvent.isComposing || event.key !== "Enter" || !event.ctrlKey) return;
          event.preventDefault();
          event.stopPropagation();
          if (!event.repeat) submitProduct();
        }}
      >
        <DialogHeader className="sticky -top-4 z-30 -mx-4 -mt-4 border-b bg-background px-4 pb-4 pt-4 pr-14 sm:-top-6 sm:-mx-6 sm:-mt-6 sm:px-6 sm:pt-6 sm:pr-16">
          <div className="flex items-center gap-3">
            <div className="hidden shrink-0 rounded-xl border border-primary/20 bg-primary/10 p-2.5 text-primary sm:block">
              <Package className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <DialogTitle className="text-xl">{product ? `Edit ${product.name}` : "Add Retail Product"}</DialogTitle>
              <DialogDescription>{product ? "Update product details and variants." : "Enter the details, add variants and save."}</DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-5 py-5">
          <section aria-labelledby={`${fieldId}-details`} className="rounded-xl border bg-card p-3 sm:p-4">
            <div className="mb-3 flex items-center gap-2.5">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-xs font-semibold text-primary">01</span>
              <h3 id={`${fieldId}-details`} className="font-semibold">Product details</h3>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {product && (
                <div className="space-y-2 sm:col-span-2">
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
                  className="h-10"
                  placeholder="e.g. T-shirts"
                  value={draft.category}
                  onChange={(e) => setDraft({ ...draft, category: e.target.value })}
                />
              </div>
            </div>
            <div className="mt-4 border-t pt-3">
              <ProductImagesField
                draft={draft}
                setDraft={setDraft}
                uploadImages={uploadImages}
                uploadingImages={uploadingImages}
              />
            </div>
          </section>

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
        </div>

        <DialogFooter className="sticky -bottom-4 z-20 -mx-4 -mb-4 flex flex-row flex-wrap items-center justify-between gap-3 border-t bg-background px-4 pb-4 pt-3 sm:-bottom-6 sm:-mx-6 sm:-mb-6 sm:border-t sm:px-6 sm:pb-6 sm:pt-3 sm:[&>*]:w-auto">
          <div className="hidden flex-1 items-center gap-2 text-xs text-muted-foreground sm:flex" aria-hidden="true">
            <kbd className="rounded border bg-muted px-1.5 py-1 font-mono">Ctrl</kbd> + <kbd className="rounded border bg-muted px-1.5 py-1 font-mono">Enter</kbd> to save
          </div>
          <div className="flex w-full gap-2 sm:w-auto">
          <Button type="button" className="flex-1 sm:flex-none" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            type="button"
            className="flex-1 sm:min-w-36 sm:flex-none"
            onClick={submitProduct}
            disabled={saveDisabled}
            aria-keyshortcuts="Control+Enter"
            title="Save product (Ctrl+Enter)"
          >
            <Save className="h-4 w-4" aria-hidden="true" />
            {saveMutation.isPending ? "Saving…" : "Save product"}
          </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
