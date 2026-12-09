// Extracted from ./RetailProductEditor.tsx to keep that module under the source-size cap.
import { useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import {
  type Brand,
  type DraftVariant,
  type Location,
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
      toast({ title: selected.length === 1 ? "Variant image uploaded" : `${selected.length} variant images uploaded` });
    } catch (error) {
      toast({
        title: retailText("retail.useProductEditorState.variantImageUploadFailed"),
        description: error instanceof Error ? error.message : "Could not upload variant image",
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
  toast,
  onOpenChange,
}: {
  draft: DraftState["draft"];
  brands: Brand[];
  hideInitialStock: boolean;
  product?: RetailProduct | null;
  toast: DraftState["toast"];
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useModuleTranslation(retailCatalog);

  return useMutation({
    mutationFn: () => saveProduct({ draft, brands, hideInitialStock, product }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["retail-products"] });
      queryClient.invalidateQueries({ queryKey: ["retail-catalog-navigation"] });
      queryClient.invalidateQueries({ queryKey: ["retail-catalog-facets"] });
      queryClient.invalidateQueries({ queryKey: ["retail-product"] });
      queryClient.invalidateQueries({ queryKey: ["retail-brands"] });
      toast({ title: product ? "Product updated" : "Product created" });
      onOpenChange(false);
    },
    onError: (error: Error) =>
      toast({
        title: t("retail.useProductEditorState.couldNotSaveProduct"),
        description: error.message,
        variant: "destructive",
      }),
  });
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
    toast,
    isCreateOnly,
    hideInitialStock,
    draft,
    setDraft,
    addingBrand,
    setAddingBrand,
    newBrandName,
    setNewBrandName,
    uploadingImages,
    uploadingVariantIndex,
    unlockedBarcodes,
    setUnlockedBarcodes,
    createBrandMutation,
    uploadImages,
  } = draftState;

  const uploadVariantImages = variantImageUploader(draftState);

  const saveMutation = useSaveProductMutation({ draft, brands, hideInitialStock, product, toast, onOpenChange });

  const updateVariant = (index: number, patch: Partial<DraftVariant>) => {
    setDraft((current) => ({
      ...current,
      variants: current.variants.map((variant, i) => (i === index ? { ...variant, ...patch } : variant)),
    }));
  };
  return {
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
  };
}
