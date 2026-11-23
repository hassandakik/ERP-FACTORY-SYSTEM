// Extracted from ./useProductEditorState.ts
import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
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

export function useProductEditorStatePart1(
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
  const [draft, setDraft] = useState<ProductDraft>(() => blankDraft());
  const [addingBrand, setAddingBrand] = useState(false);
  const [newBrandName, setNewBrandName] = useState("");
  const [uploadingImages, setUploadingImages] = useState(false);
  const [uploadingVariantIndex, setUploadingVariantIndex] = useState<number | null>(null);
  const [unlockedBarcodes, setUnlockedBarcodes] = useState<Set<number>>(new Set());

  useEffect(() => {
    if (!open) return;
    setDraft(
      product
        ? {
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
          }
        : blankDraft()
    );
    setAddingBrand(false);
    setNewBrandName("");
    setUnlockedBarcodes(new Set());
  }, [open, product]);

  const createBrandMutation = useMutation({
    mutationFn: async (name: string) => {
      const response = await apiRequest("POST", "/api/retail/brands", { name });
      return response.json() as Promise<Brand>;
    },
    onSuccess: (brand) => {
      queryClient.invalidateQueries({ queryKey: ["retail-brands"] });
      setDraft((current) => ({ ...current, brandId: brand.id }));
      setNewBrandName("");
      setAddingBrand(false);
      toast({ title: "Brand added", description: brand.name });
    },
    onError: (error: Error) =>
      toast({ title: "Could not add brand", description: error.message, variant: "destructive" }),
  });

  const uploadImages = async (files?: FileList | null) => {
    if (!files?.length) return;
    const remaining = MAX_PRODUCT_IMAGES - draft.imageUrls.length;
    if (remaining <= 0) {
      toast({ title: "Image limit reached", description: `You can upload up to ${MAX_PRODUCT_IMAGES} images.` });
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
        if (!response.ok || !body.id) throw new Error(body.message || `Could not upload ${file.name}`);
        uploadedUrls.push(`/api/retail/media/${body.id}`);
      }
      setDraft((current) => ({
        ...current,
        imageUrls: [...current.imageUrls, ...uploadedUrls].slice(0, MAX_PRODUCT_IMAGES),
      }));
      toast({ title: selected.length === 1 ? "Image uploaded" : `${selected.length} images uploaded` });
    } catch (error) {
      toast({
        title: "Image upload failed",
        description: error instanceof Error ? error.message : "Could not upload image",
        variant: "destructive",
      });
    } finally {
      setUploadingImages(false);
    }
  };
  return {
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
  };
}
