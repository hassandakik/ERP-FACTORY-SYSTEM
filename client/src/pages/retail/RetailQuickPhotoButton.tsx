import { useRef, useState } from "react";
import { ImagePlus, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { checkVariantImages, uploadVariantFiles } from "./productEditorSave";
import { MAX_VARIANT_IMAGES, type RetailProduct, type RetailVariant } from "./retailInventoryTypes";

export function RetailQuickPhotoButton({
  product,
  variant,
  disabledReason,
}: {
  product: RetailProduct;
  variant: RetailVariant;
  disabledReason: string | null;
}) {
  const input = useRef<HTMLInputElement>(null);
  const uploading = useRef(false);
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();
  const count = variant.imageUrls?.length ?? 0;
  const unavailable = disabledReason ?? (count >= MAX_VARIANT_IMAGES ? "Variant image limit reached (4)" : null);

  async function addPhoto(files: FileList) {
    if (uploading.current || unavailable || !files.length) return;
    const checked = checkVariantImages(files, count);
    if ("rejection" in checked) {
      toast(checked.rejection);
      return;
    }
    uploading.current = true;
    setBusy(true);
    try {
      const [url] = await uploadVariantFiles(checked.selected.slice(0, 1));
      const match = /^\/api\/retail\/media\/(\d+)$/.exec(url ?? "");
      const fileId = Number(match?.[1]);
      if (!Number.isSafeInteger(fileId) || fileId <= 0) throw new Error("Invalid uploaded image reference");
      await apiRequest("PATCH", `/api/retail/products/${product.id}`, {
        appendPhoto: { variantId: variant.id, fileId },
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["retail-products"] }),
        queryClient.invalidateQueries({ queryKey: ["retail-catalog-navigation"] }),
        queryClient.invalidateQueries({ queryKey: ["retail-product"] }),
        queryClient.invalidateQueries({ queryKey: ["retail-pos-items"] }),
      ]);
      toast({ title: "Photo added" });
    } catch (error) {
      toast({ title: "Could not add photo", description: (error as Error).message, variant: "destructive" });
    } finally {
      uploading.current = false;
      setBusy(false);
    }
  }

  return (
    <>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        className="hidden"
        aria-label="Choose variant photo"
        onChange={(event) => {
          const files = event.currentTarget.files;
          if (files?.length) void addPhoto(files);
          event.currentTarget.value = "";
        }}
      />
      <Button
        type="button"
        size="icon"
        variant="outline"
        className="absolute bottom-1 right-1 h-9 w-9 rounded-full bg-background shadow-sm"
        disabled={busy || Boolean(unavailable)}
        aria-label="Add photo"
        title={unavailable ?? "Add photo"}
        onClick={() => input.current?.click()}
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}
      </Button>
    </>
  );
}
