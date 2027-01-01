// Extracted from ./useProductEditorState.ts
import { useEffect, useState } from "react";
import { useSaveAction } from "@/hooks/use-save-action";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import {
  ALLOWED_IMAGE_TYPES,
  blankDraft,
  type Brand,
  type Location,
  MAX_IMAGE_BYTES,
  MAX_PRODUCT_IMAGES,
  NO_BRAND,
  type ProductDraft,
  type RetailProduct,
} from "./retailInventoryTypes";
import { retailText as text } from "@/i18n/catalog/retail";
import { doneToast, errorToast } from "@/lib/errorToast";
import { useFormDialogForm, useFormDialogValue } from "@/components/form-dialog/useFormDialogForm";
import { z } from "zod";

/** The product is edited as one draft; the save checks it and says what is missing. */
const editorSchema = z.object({ draft: z.custom<ProductDraft>() });

/** The saved product as the editor shows it. */
function draftOf(product: RetailProduct): ProductDraft {
  return {
    code: product.code,
    name: product.name,
    brandId: product.brand.name === NO_BRAND ? "" : (product.brand.id ?? ""),
    category: product.category ?? "",
    description: product.description ?? "",
    imageUrls: [...(product.imageUrls ?? [])],
    active: product.active,
    variants: product.variants.map((variant) => ({
      id: variant.id,
      color: variant.color,
      size: variant.size,
      imageUrls: [...(variant.imageUrls ?? [])],
      barcode: variant.barcode,
      sku: variant.sku ?? "",
      cost: variant.cost,
      sellingPrice: variant.sellingPrice,
      lowStockThreshold: variant.lowStockThreshold,
      active: variant.active,
      stocks: variant.stocks.length
        ? variant.stocks.map((stock) => ({
            locationId: stock.locationId,
            quantity: stock.quantity,
            expectedQuantity: stock.quantity,
          }))
        : [{ locationId: "", quantity: 0 }],
    })),
  };
}

export function useProductEditorDraft(
  product: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    product?: RetailProduct | null;
    brands: Brand[];
    locations: Location[];
  }["product"],
  open: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    product?: RetailProduct | null;
    brands: Brand[];
    locations: Location[];
  }["open"]
) {
  const { toast } = useToast();
  // Create Only adds products without opening stock or new brands (both refused by the server).
  const { isCreateOnly } = useExistingRecordChangeAccess();
  const hideInitialStock = isCreateOnly && !product;
  const form = useFormDialogForm(editorSchema, { draft: blankDraft() });
  const [draft, setDraft] = useFormDialogValue(form, "draft");
  const [createdBrands, setCreatedBrands] = useState<Brand[]>([]);
  const [uploadingImages, setUploadingImages] = useState(false);
  const [uploadingVariantIndex, setUploadingVariantIndex] = useState<number | null>(null);
  const [unlockedBarcodes, setUnlockedBarcodes] = useState<Set<number>>(new Set());

  useEffect(() => {
    if (!open) return;
    form.reset({
      draft: product ? draftOf(product) : blankDraft(),
    });
    setCreatedBrands([]);
    setUnlockedBarcodes(new Set());
  }, [open, product, form]);

  const createBrandMutation = useSaveAction({
    mutationFn: async (name: string) => {
      const response = await apiRequest("POST", "/api/retail/brands", { name });
      return response.json() as Promise<Brand>;
    },
    invalidate: [["retail-brands"]],
    success: (brand) => ({ title: text("retail.useProductEditorDraft.brandAdded"), description: brand.name }),
    onSaved: (brand) => {
      setDraft((current) => ({ ...current, brandId: brand.id }));
      setCreatedBrands((current) => [...current.filter((item) => item.id !== brand.id), brand]);
    },
    errorTitle: text("retail.useProductEditorDraft.couldNotAddBrand"),
  });

  const uploadImages = async (files?: FileList | null) => {
    if (!files?.length) return;
    const remaining = MAX_PRODUCT_IMAGES - draft.imageUrls.length;
    if (remaining <= 0) {
      toast(
        doneToast(
          text("retail.useProductEditorDraft.imageLimitReached"),
          text("retail.useProductEditorDraft.youCanUploadUpToImages", {
            MAX_PRODUCT_IMAGES,
          })
        )
      );
      return;
    }

    const selected = Array.from(files).slice(0, remaining);
    const refusal = imageRefusal(selected);
    if (refusal) {
      toast(refusal);
      return;
    }

    setUploadingImages(true);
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
        if (!response.ok || !body.id)
          throw new Error(body.message || text("retail.couldNotUpload", { name: file.name }));
        uploadedUrls.push(`/api/retail/media/${body.id}`);
      }
      setDraft((current) => ({
        ...current,
        imageUrls: [...current.imageUrls, ...uploadedUrls].slice(0, MAX_PRODUCT_IMAGES),
      }));
      toast(
        doneToast(
          selected.length === 1
            ? text("retail.imageUploaded")
            : text("retail.imagesUploaded", { count: String(selected.length) })
        )
      );
    } catch (error) {
      toast(
        errorToast(
          text("retail.useProductEditorDraft.imageUploadFailed"),
          error instanceof Error ? error.message : text("retail.couldNotUploadImage")
        )
      );
    } finally {
      setUploadingImages(false);
    }
  };
  return {
    toast,
    form,
    isCreateOnly,
    hideInitialStock,
    draft,
    setDraft,
    uploadingImages,
    uploadingVariantIndex,
    setUploadingVariantIndex,
    unlockedBarcodes,
    setUnlockedBarcodes,
    createBrandMutation,
    createdBrands,
    uploadImages,
  };
}

/** The error toast for the first picked file that cannot be uploaded, if any. */
function imageRefusal(files: File[]) {
  if (files.some((file) => !ALLOWED_IMAGE_TYPES.has(file.type)))
    return errorToast(
      text("retail.useProductEditorDraft.unsupportedImage"),
      text("retail.useProductEditorDraft.useJpgPngWebpOrGif")
    );
  const tooLarge = files.find((file) => file.size > MAX_IMAGE_BYTES);
  return tooLarge
    ? errorToast(
        text("retail.useProductEditorDraft.imageTooLarge"),
        text("retail.useProductEditorDraft.isLargerThan10Mb", { name: tooLarge.name })
      )
    : null;
}
