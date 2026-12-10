// Extracted from ./ProductVariantCard.tsx: the photo upload and ordering of one variant.
import { useId } from "react";
import { ImagePlus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { retailImageDisplayUrl } from "@/lib/retailImageUrl";
import { MAX_VARIANT_IMAGES } from "./retailInventoryTypes";
import { putPhotoFirst } from "./useProductEditorState";
import type { EditorState, VariantProps } from "./ProductVariantCard";

function VariantImageThumb({
  variant,
  variantIndex,
  updateVariant,
  src,
  imageIndex,
}: VariantProps & { src: string; imageIndex: number }) {
  return (
    <div className="relative h-24 w-24 overflow-hidden rounded-md border bg-muted">
      <img
        src={retailImageDisplayUrl(src, true)}
        alt={`Variant photo ${imageIndex + 1}`}
        className="h-full w-full object-cover"
      />
      <Button
        type="button"
        size="icon"
        variant="destructive"
        className="no-default-hover-elevate no-default-active-elevate absolute right-1 top-1 z-10 h-9 w-9 shadow-sm hover:brightness-110"
        title="Delete photo"
        onClick={() =>
          updateVariant(variantIndex, {
            imageUrls: variant.imageUrls.filter((_, index) => index !== imageIndex),
          })
        }
        aria-label={`Remove variant photo ${imageIndex + 1}`}
      >
        <Trash2 className="h-4 w-4" aria-hidden="true" />
      </Button>
      {imageIndex === 0 ? (
        <span className="absolute bottom-1 left-1 rounded bg-primary px-1 py-0.5 text-[10px] font-semibold text-primary-foreground">
          Main
        </span>
      ) : (
        <button
          type="button"
          className="absolute bottom-1 left-1 rounded bg-background/95 px-1 py-0.5 text-[10px] font-semibold shadow hover:bg-background"
          onClick={() =>
            updateVariant(variantIndex, {
              imageUrls: putPhotoFirst(variant.imageUrls, imageIndex),
            })
          }
          aria-label={`Set variant photo ${imageIndex + 1} as main image`}
        >
          Set main
        </button>
      )}
    </div>
  );
}

export function VariantImages({
  uploadVariantImages,
  uploadingVariantIndex,
  ...props
}: VariantProps & Pick<EditorState, "uploadVariantImages" | "uploadingVariantIndex">) {
  const { variant, variantIndex } = props;
  const inputId = useId();
  return (
    <div className="space-y-2 border-t pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-medium">Variant images <span className="ml-1 text-xs font-normal text-muted-foreground">{variant.imageUrls.length}/{MAX_VARIANT_IMAGES}</span></p>
          <p className="text-xs text-muted-foreground">Optional · for this color and size</p>
        </div>
        <div className="relative shrink-0">
          <input
            id={inputId}
            aria-label="Variant images"
            className="peer sr-only"
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            multiple
            disabled={uploadingVariantIndex !== null || variant.imageUrls.length >= MAX_VARIANT_IMAGES}
            onChange={(e) => {
              void uploadVariantImages(variantIndex, e.target.files);
              e.currentTarget.value = "";
            }}
          />
          <Label htmlFor={inputId} className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-md border border-input bg-background px-3 py-2 text-sm font-medium hover:bg-muted peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-disabled:cursor-not-allowed peer-disabled:opacity-50">
            <ImagePlus className="h-4 w-4 text-primary" aria-hidden="true" />
            {uploadingVariantIndex === variantIndex ? "Uploading…" : "Add variant photos"}
          </Label>
        </div>
      </div>
      {uploadingVariantIndex === variantIndex && <p role="status" className="sr-only">Uploading variant image…</p>}
      {variant.imageUrls.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {variant.imageUrls.map((src, imageIndex) => (
            <VariantImageThumb key={`${src}-${imageIndex}`} {...props} src={src} imageIndex={imageIndex} />
          ))}
        </div>
      )}
    </div>
  );
}
