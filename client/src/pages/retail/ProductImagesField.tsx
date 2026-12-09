import { useId } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { retailImageDisplayUrl } from "@/lib/retailImageUrl";
import { MAX_PRODUCT_IMAGES } from "./retailInventoryTypes";
import { putPhotoFirst, type useProductEditorState } from "./useProductEditorState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";

type EditorState = ReturnType<typeof useProductEditorState>;

function ProductImageThumb({
  src,
  index,
  setDraft,
}: {
  src: string;
  index: number;
  setDraft: EditorState["setDraft"];
}) {
  const { t } = useModuleTranslation(retailCatalog);

  return (
    <div className="group relative h-28 w-28 overflow-hidden rounded-lg border bg-muted">
      <img
        src={retailImageDisplayUrl(src, true)}
        alt={t("retail.productImagesField.productPhoto", { value: String(index + 1) })}
        className="h-full w-full object-cover"
      />
      <Button
        type="button"
        size="icon"
        variant="destructive"
        className="no-default-hover-elevate no-default-active-elevate absolute right-1 top-1 z-10 h-9 w-9 shadow-sm hover:brightness-110"
        title={t("retail.productImagesField.deletePhoto")}
        onClick={() =>
          setDraft((current) => ({
            ...current,
            imageUrls: current.imageUrls.filter((_, imageIndex) => imageIndex !== index),
          }))
        }
        aria-label={t("retail.productImagesField.removeProductPhoto", { value: String(index + 1) })}
      >
        <Trash2 className="h-4 w-4" aria-hidden="true" />
      </Button>
      {index === 0 ? (
        <span className="absolute bottom-1 left-1 rounded bg-primary px-1.5 py-0.5 text-[10px] font-semibold text-primary-foreground">
          {t("retail.productImagesField.main")}
        </span>
      ) : (
        <button
          type="button"
          className="absolute bottom-1 left-1 rounded bg-background/95 px-1.5 py-1 text-[10px] font-semibold text-foreground shadow hover:bg-background"
          onClick={() =>
            setDraft((current) => ({
              ...current,
              imageUrls: putPhotoFirst(current.imageUrls, index),
            }))
          }
          aria-label={t("retail.productImagesField.setProductPhotoAsMainImage", { value: String(index + 1) })}
        >
          {t("retail.productImagesField.setMain")}
        </button>
      )}
    </div>
  );
}

/** The product's photos: upload, remove, and choose the main inventory image. */
export function ProductImagesField({
  draft,
  setDraft,
  uploadImages,
  uploadingImages,
}: Pick<EditorState, "draft" | "setDraft" | "uploadImages" | "uploadingImages">) {
  const { t } = useModuleTranslation(retailCatalog);

  const inputId = useId();
  return (
    <div className="space-y-3 md:col-span-2">
      <div>
        <Label htmlFor={inputId}>{t("retail.productImagesField.productImages")}</Label>
        <p className="mt-1 text-xs text-muted-foreground">{t("retail.productImagesField.uploadJpgPngWebpOrGif")}</p>
      </div>
      <Input
        id={inputId}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        multiple
        disabled={uploadingImages || draft.imageUrls.length >= MAX_PRODUCT_IMAGES}
        onChange={(e) => {
          void uploadImages(e.target.files);
          e.currentTarget.value = "";
        }}
      />
      {uploadingImages && (
        <p className="text-sm text-muted-foreground">{t("retail.productImagesField.uploadingImage")}</p>
      )}
      {draft.imageUrls.length > 0 && (
        <div className="flex flex-wrap gap-3">
          {draft.imageUrls.map((src, index) => (
            <ProductImageThumb key={`${src}-${index}`} src={src} index={index} setDraft={setDraft} />
          ))}
        </div>
      )}
    </div>
  );
}
