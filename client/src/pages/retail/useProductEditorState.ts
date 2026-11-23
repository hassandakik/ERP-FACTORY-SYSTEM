// Extracted from ./RetailProductEditor.tsx to keep that module under the source-size cap.
import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import {
  ALLOWED_IMAGE_TYPES,
  type Brand,
  buildInternalProductCode,
  type DraftVariant,
  type Location,
  MAX_IMAGE_BYTES,
  MAX_VARIANT_IMAGES,
  NO_BRAND,
  type RetailProduct,
} from "./retailInventoryTypes";
import { useProductEditorStatePart1 } from "./useProductEditorStatePart1";

/** Image order is persisted; the first photo is the inventory cover image. */
export function putPhotoFirst(images: string[], index: number): string[] {
  if (index <= 0 || index >= images.length) return images;
  return [images[index], ...images.filter((_, photoIndex) => photoIndex !== index)];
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
  const step1Result = useProductEditorStatePart1(product, open);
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
    setUploadingVariantIndex,
    unlockedBarcodes,
    setUnlockedBarcodes,
    createBrandMutation,
    uploadImages,
  } = step1Result;

  const uploadVariantImages = async (variantIndex: number, files?: FileList | null) => {
    if (!files?.length) return;
    const currentImages = draft.variants[variantIndex]?.imageUrls ?? [];
    const remaining = MAX_VARIANT_IMAGES - currentImages.length;
    if (remaining <= 0) {
      toast({
        title: "Variant image limit reached",
        description: `You can upload up to ${MAX_VARIANT_IMAGES} images per variant.`,
      });
      return;
    }

    const selected = Array.from(files).slice(0, remaining);
    const invalidType = selected.find((file) => !ALLOWED_IMAGE_TYPES.has(file.type));
    if (invalidType) {
      toast({
        title: "Unsupported image",
        description: "Use JPG, PNG, WEBP or GIF images.",
        variant: "destructive",
      });
      return;
    }
    const tooLarge = selected.find((file) => file.size > MAX_IMAGE_BYTES);
    if (tooLarge) {
      toast({
        title: "Image too large",
        description: `${tooLarge.name} is larger than 10 MB.`,
        variant: "destructive",
      });
      return;
    }

    setUploadingVariantIndex(variantIndex);
    try {
      const uploadedUrls: string[] = [];
      for (const file of selected) {
        const formData = new FormData();
        formData.append("file", file);
        const response = await fetch("/api/files/upload", {
          method: "POST",
          body: formData,
          credentials: "include",
        });
        const body = await response.json().catch(() => ({}));
        if (!response.ok || !body.id) throw new Error(body.message || `Could not upload ${file.name}`);
        uploadedUrls.push(`/api/retail/media/${body.id}`);
      }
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
        title: "Variant image upload failed",
        description: error instanceof Error ? error.message : "Could not upload variant image",
        variant: "destructive",
      });
    } finally {
      setUploadingVariantIndex(null);
    }
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const variants = draft.variants.map((variant) => ({
        id: variant.id,
        color: variant.color.trim(),
        size: variant.size.trim(),
        imageUrls: variant.imageUrls,
        barcode: variant.barcode.trim(),
        sku: variant.sku.trim() || null,
        cost: Number(variant.cost),
        sellingPrice: Number(variant.sellingPrice),
        lowStockThreshold: Number(variant.lowStockThreshold),
        active: variant.active,
        stocks: hideInitialStock
          ? []
          : variant.stocks
              .filter((stock) => stock.locationId !== "")
              .map((stock) => ({
                locationId: Number(stock.locationId),
                quantity: Number(stock.quantity),
                expectedQuantity: stock.expectedQuantity,
              })),
      }));

      if (!draft.name.trim()) throw new Error("Item name is required");
      if (!variants.length || variants.some((variant) => !variant.color || !variant.size)) {
        throw new Error("Every variant needs a color and size");
      }

      const selectedBrandName =
        draft.brandId === "" ? NO_BRAND : brands.find((brand) => brand.id === Number(draft.brandId))?.name || NO_BRAND;
      const internalCode = draft.code.trim() || buildInternalProductCode(draft.name, selectedBrandName);
      const payload = {
        code: internalCode,
        name: draft.name.trim(),
        brandId: draft.brandId === "" ? undefined : Number(draft.brandId),
        brandName: draft.brandId === "" ? NO_BRAND : undefined,
        category: draft.category.trim() || null,
        // Description is not edited here; keep whatever the product already has (quick add / import).
        description: draft.description.trim() || null,
        imageUrls: draft.imageUrls,
        active: draft.active,
        variants,
      };
      const response = await apiRequest(
        product ? "PATCH" : "POST",
        product ? `/api/retail/products/${product.id}` : "/api/retail/products",
        payload
      );
      return response.json();
    },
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
      toast({ title: "Could not save product", description: error.message, variant: "destructive" }),
  });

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
