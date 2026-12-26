import { useEffect, useState, type RefObject } from "react";
import { Camera, Loader2, Upload, Webcam } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { cn } from "@/lib/utils";
import { uploadRetailPhoto } from "./retailPhotoUpload";
import { MAX_VARIANT_IMAGES, type RetailVariant } from "./retailInventoryTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog, retailText } from "@/i18n/catalog/retail";

export type Placement = "overlay" | "inline";

/** An object URL for the chosen file, revoked when the file changes. */
export function useFilePreview(file: File | null) {
  const [preview, setPreview] = useState("");
  useEffect(() => {
    if (!file) {
      setPreview("");
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return preview;
}

/** Uploads the photo and appends it to the variant. */
export async function appendVariantPhoto(productId: number, variantId: number, file: File, makeMain: boolean) {
  const url = await uploadRetailPhoto(file);
  const match = /^\/api\/retail\/media\/(\d+)$/.exec(url);
  const fileId = Number(match?.[1]);
  if (!Number.isSafeInteger(fileId) || fileId <= 0) throw new Error(retailText("retail.invalidUploadedImageReference"));
  await apiRequest("PATCH", `/api/retail/products/${productId}`, {
    appendPhoto: { variantId, fileId, makeMain },
  });
}

/** Refreshes every retail view that shows product photos. */
export async function refreshRetailPhotoQueries() {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ["retail-products"] }),
    queryClient.invalidateQueries({ queryKey: ["retail-catalog-navigation"] }),
    queryClient.invalidateQueries({ queryKey: ["retail-catalog-facets"] }),
    queryClient.invalidateQueries({ queryKey: ["retail-product"] }),
    queryClient.invalidateQueries({ queryKey: ["retail-pos-items"] }),
  ]);
}

export function QuickPhotoTrigger({
  placement,
  className,
  busy,
  unavailable,
  onOpen,
}: {
  placement: Placement;
  className?: string;
  busy: boolean;
  unavailable: string | null;
  onOpen: () => void;
}) {
  const { t } = useModuleTranslation(retailCatalog);
  return (
    // The shared Button elevation utility sets position: relative. Keep the
    // absolute placement on an independent wrapper, outside that utility.
    <span
      data-testid="retail-photo-action"
      data-placement={placement}
      className={cn(
        "inline-flex shrink-0 items-center justify-center",
        placement === "overlay" ? "absolute end-2 top-2 z-20" : "self-center"
      )}
      title={unavailable ?? undefined}
    >
      <Button
        type="button"
        size="icon"
        variant={placement === "overlay" ? "outline" : "ghost"}
        className={cn(
          "no-default-hover-elevate h-10 w-10 shrink-0 rounded-lg p-0",
          placement === "overlay"
            ? "border-border/70 bg-background/95 text-foreground shadow-sm hover:bg-background"
            : "text-muted-foreground hover:bg-muted hover:text-foreground sm:h-9 sm:w-9",
          className
        )}
        disabled={busy || Boolean(unavailable)}
        aria-label={t("retail.retailQuickPhotoButton.addPhoto")}
        title={unavailable ?? t("retail.takeOrUploadPhoto")}
        onClick={onOpen}
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-5 w-5" />}
      </Button>
    </span>
  );
}

export function PhotoVariantSelect({
  variants,
  variantId,
  disabled,
  onChange,
}: {
  variants: RetailVariant[];
  variantId: number | null;
  disabled: boolean;
  onChange: (variantId: number) => void;
}) {
  const { t } = useModuleTranslation(retailCatalog);
  return (
    <label className="block space-y-1 text-sm">
      <span>{t("retail.retailQuickPhotoButton.colorSize")}</span>
      <select
        aria-label={t("retail.retailQuickPhotoButton.photoVariant")}
        value={variantId ?? ""}
        disabled={disabled}
        className="block h-10 w-full rounded-md border bg-background px-2"
        onChange={(event) => onChange(Number(event.target.value))}
      >
        {variants.map((row) => (
          <option key={row.id} value={row.id} disabled={row.imageUrls.length >= MAX_VARIANT_IMAGES}>
            {row.color} / {row.size} ({row.imageUrls.length}/{MAX_VARIANT_IMAGES})
          </option>
        ))}
      </select>
    </label>
  );
}

export function HiddenImageInput({
  inputRef,
  label,
  capture,
  onChoose,
}: {
  inputRef: RefObject<HTMLInputElement | null>;
  label: string;
  capture?: "environment";
  onChoose: (file: File) => void;
}) {
  return (
    <input
      ref={inputRef}
      type="file"
      accept="image/*"
      capture={capture}
      className="hidden"
      aria-label={label}
      onChange={(event) => {
        const chosen = event.currentTarget.files?.[0];
        if (chosen) onChoose(chosen);
        event.currentTarget.value = "";
      }}
    />
  );
}

export function PhotoSourceButtons({
  busy,
  showWebcam,
  onTakePhoto,
  onUpload,
  onWebcam,
}: {
  busy: boolean;
  showWebcam: boolean;
  onTakePhoto: () => void;
  onUpload: () => void;
  onWebcam: () => void;
}) {
  const { t } = useModuleTranslation(retailCatalog);
  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          className="min-w-0 whitespace-normal"
          onClick={onTakePhoto}
        >
          <Camera className="me-2 h-4 w-4 shrink-0" /> {t("retail.retailQuickPhotoButton.takePhoto")}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          className="min-w-0 whitespace-normal"
          onClick={onUpload}
        >
          <Upload className="me-2 h-4 w-4 shrink-0" /> {t("retail.retailQuickPhotoButton.uploadPhoto")}
        </Button>
      </div>
      {showWebcam && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={busy}
          className="w-full justify-center gap-2 text-muted-foreground"
          onClick={onWebcam}
        >
          <Webcam className="h-4 w-4 shrink-0" /> {t("retail.retailQuickPhotoButton.useWebcam")}
        </Button>
      )}
    </>
  );
}

export function QuickPhotoFooter({
  busy,
  saveDisabled,
  onCancel,
  onSave,
}: {
  busy: boolean;
  saveDisabled: boolean;
  onCancel: () => void;
  onSave: () => void;
}) {
  const { t } = useModuleTranslation(retailCatalog);
  return (
    <DialogFooter className="shrink-0">
      <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>
        {t("retail.retailQuickPhotoButton.cancel")}
      </Button>
      <Button type="button" disabled={saveDisabled} onClick={onSave}>
        {busy ? t("retail.saving") : t("retail.savePhoto")}
      </Button>
    </DialogFooter>
  );
}
