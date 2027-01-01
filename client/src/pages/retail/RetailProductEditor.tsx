import { useId } from "react";
import { Package, Save } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Brand, Location, RetailProduct } from "./retailInventoryTypes";
import { useProductEditorState } from "./useProductEditorState";
import { ProductImagesField } from "./ProductImagesField";
import { ProductEditorSection } from "./ProductEditorSection";
import { RetailProductBrandPicker } from "./RetailProductBrandPicker";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";
import { FormDialog } from "@/components/form-dialog/FormDialog";

export function ProductEditor(props: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  product?: RetailProduct | null;
  brands: Brand[];
  locations: Location[];
}) {
  const { t } = useModuleTranslation(retailCatalog);

  const {
    brands,
    createBrandMutation,
    draft,
    form,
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
  const saveDisabled =
    saveMutation.isPending || createBrandMutation.isPending || uploadingImages || uploadingVariantIndex !== null;

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      form={form}
      title={<ProductEditorTitle product={product} />}
      description={product ? t("retail.updateProductDetailsAnd") : t("retail.enterTheDetailsAdd")}
      // Opening fills the form from the product.
      resetValues={() => form.getValues()}
      onSubmit={() => saveMutation.mutateAsync()}
      submitKey="ctrl-enter"
      pending={saveMutation.isPending}
      submit={{
        disabled: saveDisabled,
        label: (
          <>
            <Save className="h-4 w-4" aria-hidden="true" />
            {t("retail.saveProduct")}
          </>
        ),
        pendingLabel: t("retail.saving"),
      }}
      cancel={{ label: t("retail.retailProductEditor.cancel") }}
      otherErrors="caller"
      contentClassName="max-w-5xl sm:max-w-5xl"
      bodyClassName="gap-5"
      extraActions={
        <div
          className="hidden flex-1 items-center gap-2 text-xs text-muted-foreground sm:flex"
          aria-hidden="true"
          title={t("retail.retailProductEditor.saveProductCtrlEnter")}
        >
          <kbd className="rounded border bg-muted px-1.5 py-1 font-mono">Ctrl</kbd> +{" "}
          <kbd className="rounded border bg-muted px-1.5 py-1 font-mono">Enter</kbd>{" "}
          {t("retail.retailProductEditor.toSave")}
        </div>
      }
    >
      <section aria-labelledby={`${fieldId}-details`} className="rounded-xl border bg-card p-3 sm:p-4">
        <div className="mb-3 flex items-center gap-2.5">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-xs font-semibold text-primary">
            01
          </span>
          <h3 id={`${fieldId}-details`} className="font-semibold">
            {t("retail.retailProductEditor.productDetails")}
          </h3>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {product && (
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor={`${fieldId}-name`}>{t("retail.retailProductEditor.itemName")}</Label>
              <Input
                id={`${fieldId}-name`}
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              />
            </div>
          )}
          <RetailProductBrandPicker
            brands={brands}
            value={draft.brandId}
            canCreate={!isCreateOnly}
            pending={createBrandMutation.isPending}
            createBrand={createBrandMutation.mutateAsync}
            selectBrand={(brandId) => setDraft((current) => ({ ...current, brandId }))}
          />
          <div className="space-y-2">
            <Label htmlFor={`${fieldId}-category`}>{t("retail.retailProductEditor.category")}</Label>
            <Input
              id={`${fieldId}-category`}
              className="h-10"
              placeholder={t("retail.retailProductEditor.eGTShirts")}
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
    </FormDialog>
  );
}

function ProductEditorTitle({ product }: { product: ReturnType<typeof useProductEditorState>["product"] }) {
  const { t } = useModuleTranslation(retailCatalog);
  return (
    <span className="flex items-center gap-3 text-xl">
      <span className="hidden shrink-0 rounded-xl border border-primary/20 bg-primary/10 p-2.5 text-primary sm:block">
        <Package className="h-5 w-5" aria-hidden="true" />
      </span>
      {product ? t("retail.edit2", { name: product.name }) : t("retail.addRetailProduct")}
    </span>
  );
}
