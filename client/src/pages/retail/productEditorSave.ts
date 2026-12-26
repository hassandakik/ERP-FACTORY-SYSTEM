// Extracted from ./useProductEditorState.ts: variant image checks and upload, and the product save request.
import { apiRequest } from "@/lib/queryClient";
import {
  ALLOWED_IMAGE_TYPES,
  type Brand,
  buildInternalProductCode,
  MAX_IMAGE_BYTES,
  MAX_VARIANT_IMAGES,
  NO_BRAND,
  type RetailProduct,
} from "./retailInventoryTypes";
import type { useProductEditorDraft } from "./useProductEditorDraft";
import { retailText } from "@/i18n/catalog/retail";

type Draft = ReturnType<typeof useProductEditorDraft>["draft"];

interface ImageRejection {
  title: string;
  description: string;
  variant?: "destructive";
}

/** The files to upload (up to the variant's remaining slots), or why they are rejected. */
export function checkVariantImages(
  files: FileList,
  currentCount: number
): { selected: File[] } | { rejection: ImageRejection } {
  const remaining = MAX_VARIANT_IMAGES - currentCount;
  if (remaining <= 0) {
    return {
      rejection: {
        title: retailText("retail.variantImageLimitReached"),
        description: retailText("retail.youCanUploadUp", { MAX_VARIANT_IMAGES }),
      },
    };
  }

  const selected = Array.from(files).slice(0, remaining);
  const invalidType = selected.find((file) => !ALLOWED_IMAGE_TYPES.has(file.type));
  if (invalidType) {
    return {
      rejection: {
        title: retailText("retail.unsupportedImage"),
        description: retailText("retail.useJpgPngWebp"),
        variant: "destructive",
      },
    };
  }
  const tooLarge = selected.find((file) => file.size > MAX_IMAGE_BYTES);
  if (tooLarge) {
    return {
      rejection: {
        title: retailText("retail.imageTooLarge"),
        description: retailText("retail.isLargerThan10", { name: tooLarge.name }),
        variant: "destructive",
      },
    };
  }
  return { selected };
}

/** Uploads the files one by one and returns their retail media URLs, in order. */
export async function uploadVariantFiles(selected: File[]): Promise<string[]> {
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
      throw new Error(body.message || retailText("retail.couldNotUpload", { name: file.name }));
    uploadedUrls.push(`/api/retail/media/${body.id}`);
  }
  return uploadedUrls;
}

function variantPayload(variant: Draft["variants"][number], hideInitialStock: boolean) {
  return {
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
  };
}

function productPayload(draft: Draft, brands: Brand[], variants: ReturnType<typeof variantPayload>[]) {
  const selectedBrandName =
    draft.brandId === "" ? NO_BRAND : brands.find((brand) => brand.id === Number(draft.brandId))?.name || NO_BRAND;
  const name =
    draft.name.trim() || draft.category.trim() || (selectedBrandName !== NO_BRAND ? selectedBrandName : "Retail item");
  const internalCode = draft.code.trim() || buildInternalProductCode(name, selectedBrandName);
  return {
    code: internalCode,
    name,
    brandId: draft.brandId === "" ? undefined : Number(draft.brandId),
    brandName: draft.brandId === "" ? NO_BRAND : undefined,
    category: draft.category.trim() || null,
    // Description is not edited here; keep whatever the product already has (quick add / import).
    description: draft.description.trim() || null,
    imageUrls: draft.imageUrls,
    active: draft.active,
    variants,
  };
}

/** Validates the draft and creates or updates the product. */
export async function saveProduct({
  draft,
  brands,
  hideInitialStock,
  product,
}: {
  draft: Draft;
  brands: Brand[];
  hideInitialStock: boolean;
  product?: RetailProduct | null;
}) {
  const variants = draft.variants.map((variant) => variantPayload(variant, hideInitialStock));

  if (product && !draft.name.trim()) throw new Error(retailText("retail.itemNameIsRequired"));
  if (!variants.length || variants.some((variant) => !variant.color || !variant.size)) {
    throw new Error(retailText("retail.everyVariantNeedsA"));
  }

  const payload = productPayload(draft, brands, variants);
  const response = await apiRequest(
    product ? "PATCH" : "POST",
    product ? `/api/retail/products/${product.id}` : "/api/retail/products",
    payload
  );
  return response.json();
}
