import { useId } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NO_BRAND, type Brand, type Location, type RetailProduct } from "./retailInventoryTypes";
import { useProductEditorState } from "./useProductEditorState";
import { ProductImagesField } from "./ProductImagesField";
import { ProductEditorSection } from "./ProductEditorSection";
import { SelectContent, SelectItem, SelectTrigger, SelectValue, Select } from "@/components/ui/select";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";

export function ProductEditor(props: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  product?: RetailProduct | null;
  brands: Brand[];
  locations: Location[];
}) {
  const { t } = useModuleTranslation(retailCatalog);

  const {
    addingBrand,
    brands,
    createBrandMutation,
    draft,
    hideInitialStock,
    isCreateOnly,
    locations,
    newBrandName,
    onOpenChange,
    open,
    product,
    saveMutation,
    setAddingBrand,
    setDraft,
    setNewBrandName,
    setUnlockedBarcodes,
    unlockedBarcodes,
    updateVariant,
    uploadImages,
    uploadVariantImages,
    uploadingImages,
    uploadingVariantIndex,
  } = useProductEditorState(props);
  const fieldId = useId();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{product ? `Edit ${product.name}` : "Add Retail Product"}</DialogTitle>
        </DialogHeader>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor={`${fieldId}-name`}>{t("retail.retailProductEditor.itemName")}</Label>
            <Input
              id={`${fieldId}-name`}
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Label>{t("retail.retailProductEditor.brand")}</Label>
              {!isCreateOnly && (
                <Button type="button" size="sm" variant="ghost" onClick={() => setAddingBrand((current) => !current)}>
                  <Plus className="mr-1 h-4 w-4" /> {t("retail.retailProductEditor.addBrand")}
                </Button>
              )}
            </div>
            <Select
              value={draft.brandId === "" ? "__none__" : String(draft.brandId)}
              onValueChange={(v) => setDraft({ ...draft, brandId: v !== "__none__" ? Number(v) : "" })}
            >
              <SelectTrigger className="h-10 w-full text-sm" aria-label={t("retail.retailProductEditor.brand")}>
                <SelectValue placeholder={NO_BRAND} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">{NO_BRAND}</SelectItem>
                {brands
                  .filter((brand) => !brand.isNoBrand)
                  .map((brand) => (
                    <SelectItem key={brand.id} value={String(brand.id)}>
                      {brand.name}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
            {addingBrand && (
              <div className="flex gap-2">
                <Input
                  value={newBrandName}
                  aria-label={t("retail.retailProductEditor.newBrandName")}
                  placeholder={t("retail.retailProductEditor.newBrandName")}
                  onChange={(e) => setNewBrandName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      if (newBrandName.trim()) createBrandMutation.mutate(newBrandName.trim());
                    }
                  }}
                />
                <Button
                  type="button"
                  disabled={!newBrandName.trim() || createBrandMutation.isPending}
                  onClick={() => createBrandMutation.mutate(newBrandName.trim())}
                >
                  {t("retail.retailProductEditor.save")}
                </Button>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor={`${fieldId}-category`}>{t("retail.retailProductEditor.category")}</Label>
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
            {t("retail.retailProductEditor.cancel")}
          </Button>
          <Button
            onClick={() => saveMutation.mutate()}
            disabled={saveMutation.isPending || uploadingImages || uploadingVariantIndex !== null}
          >
            {saveMutation.isPending ? "Saving…" : "Save product"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
