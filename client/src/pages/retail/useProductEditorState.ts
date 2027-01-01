// Extracted from ./RetailProductEditor.tsx to keep that module under the source-size cap.
import { useEffect } from "react";
import { useSaveAction } from "@/hooks/use-save-action";
import {
  type Brand,
  type DraftVariant,
  type Location,
  getDefaultRetailStockLocationId,
  MAX_VARIANT_IMAGES,
  type RetailProduct,
} from "./retailInventoryTypes";
import { checkVariantImages, saveProduct, uploadVariantFiles } from "./productEditorSave";
import { useProductEditorDraft } from "./useProductEditorDraft";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog, retailText } from "@/i18n/catalog/retail";

/** Image order is persisted; the first photo is the inventory cover image. */
export function putPhotoFirst(images: string[], index: number): string[] {
  if (index <= 0 || index >= images.length) return images;
  return [images[index], ...images.filter((_, photoIndex) => photoIndex !== index)];
}

type DraftState = ReturnType<typeof useProductEditorDraft>;

/** Checks and uploads photos for one variant, then appends them to its draft (up to the variant limit). */
function variantImageUploader({ draft, setDraft, toast, setUploadingVariantIndex }: DraftState) {
  return async (variantIndex: number, files?: FileList | null) => {
    if (!files?.length) return;
    const currentImages = draft.variants[variantIndex]?.imageUrls ?? [];
    const checked = checkVariantImages(files, currentImages.length);
    if ("rejection" in checked) {
      toast(checked.rejection);
      return;
    }
    const { selected } = checked;

    setUploadingVariantIndex(variantIndex);
    try {
      const uploadedUrls = await uploadVariantFiles(selected);
      setDraft((current) => ({
        ...current,
        variants: current.variants.map((variant, index) =>
          index === variantIndex
            ? { ...variant, imageUrls: [...variant.imageUrls, ...uploadedUrls].slice(0, MAX_VARIANT_IMAGES) }
            : variant
        ),
      }));
      toast({
        title:
          selected.length === 1
            ? retailText("retail.variantImageUploaded")
            : retailText("retail.variantImagesUploaded", { count: String(selected.length) }),
      });
    } catch (error) {
      toast({
        title: retailText("retail.useProductEditorState.variantImageUploadFailed"),
        description: error instanceof Error ? error.message : retailText("retail.couldNotUploadVariant"),
        variant: "destructive",
      });
    } finally {
      setUploadingVariantIndex(null);
    }
  };
}

function useSaveProductMutation({
  draft,
  brands,
  hideInitialStock,
  product,
  onOpenChange,
}: {
  draft: DraftState["draft"];
  brands: Brand[];
  hideInitialStock: boolean;
  product?: RetailProduct | null;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useModuleTranslation(retailCatalog);

  return useSaveAction({
    mutationFn: () => saveProduct({ draft, brands, hideInitialStock, product }),
    invalidate: [
      ["retail-products"],
      ["retail-catalog-navigation"],
      ["retail-catalog-facets"],
      ["retail-product"],
      ["retail-brands"],
    ],
    success: product ? retailText("retail.productUpdated") : retailText("retail.productCreated"),
    onSaved: () => {
      onOpenChange(false);
    },
    errorTitle: t("retail.useProductEditorState.couldNotSaveProduct"),
  });
}

/** Puts new variants without a stock location into the main one. */
function fillMainLocation(mainLocationId: number) {
  return (current: DraftState["draft"]) => {
    let changed = false;
    const variants = current.variants.map((variant) => {
      if (
        variant.id !== undefined ||
        variant.stocks[0]?.locationId !== "" ||
        variant.stocks.some((stock) => stock.locationId === mainLocationId)
      )
        return variant;
      changed = true;
      return {
        ...variant,
        stocks: variant.stocks.map((stock, index) => (index === 0 ? { ...stock, locationId: mainLocationId } : stock)),
      };
    });
    return changed ? { ...current, variants } : current;
  };
}

export function useProductEditorState({
  open,
  onOpenChange,
  product,
  brands,
  locations,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  product?: RetailProduct | null;
  brands: Brand[];
  locations: Location[];
}) {
  const draftState = useProductEditorDraft(product, open);
  const {
    form,
    isCreateOnly,
    hideInitialStock,
    draft,
    setDraft,
    uploadingImages,
    uploadingVariantIndex,
    unlockedBarcodes,
    setUnlockedBarcodes,
    createBrandMutation,
    createdBrands,
    uploadImages,
  } = draftState;

  const mainLocationId = getDefaultRetailStockLocationId(locations);

  // Also handles the locations query resolving after the editor opens.
  // Only initialize new variants; do not rewrite persisted stock or a chosen location.
  useEffect(() => {
    if (!open || hideInitialStock || mainLocationId === "") return;
    const fill = fillMainLocation(mainLocationId);
    // A location filled in for the user is not an unsaved change of theirs.
    if (form.formState.isDirty) setDraft(fill);
    else form.reset({ draft: fill(form.getValues("draft")) });
  }, [open, product, hideInitialStock, mainLocationId, setDraft, form]);

  const uploadVariantImages = variantImageUploader(draftState);

  const brandOptions = [...new Map([...createdBrands, ...brands].map((brand) => [brand.id, brand])).values()];
  const saveMutation = useSaveProductMutation({
    draft,
    brands: brandOptions,
    hideInitialStock,
    product,
    onOpenChange,
  });

  const updateVariant = (index: number, patch: Partial<DraftVariant>) => {
    setDraft((current) => ({
      ...current,
      variants: current.variants.map((variant, i) => (i === index ? { ...variant, ...patch } : variant)),
    }));
  };
  return {
    brands: brandOptions,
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
  };
}
