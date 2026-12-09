import { useEffect, useRef, useState } from "react";
import { Camera, Loader2, Upload, Webcam } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { cn } from "@/lib/utils";
import { uploadRetailPhoto } from "./retailPhotoUpload";
import { RetailPhotoCamera } from "./RetailPhotoCamera";
import { MAX_VARIANT_IMAGES, type RetailProduct, type RetailVariant } from "./retailInventoryTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";

export function RetailQuickPhotoButton({
  product,
  variants,
  disabledReason,
  placement = "overlay",
  className,
}: {
  product: RetailProduct;
  variants: RetailVariant[];
  disabledReason: string | null;
  placement?: "overlay" | "inline";
  className?: string;
}) {
  const { t } = useModuleTranslation(retailCatalog);

  const input = useRef<HTMLInputElement>(null);
  const nativeCamera = useRef<HTMLInputElement>(null);
  const uploading = useRef(false);
  const [open, setOpen] = useState(false);
  const [variantId, setVariantId] = useState<number | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [camera, setCamera] = useState(false);
  const [cameraAttempt, setCameraAttempt] = useState(0);
  const [main, setMain] = useState(true);
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();
  const variant = variants.find((row) => row.id === variantId);
  const available = variants.filter((row) => row.imageUrls.length < MAX_VARIANT_IMAGES);
  const unavailable =
    disabledReason ??
    (!variants.length ? "No matching variants" : !available.length ? "Variant image limit reached (4)" : null);

  useEffect(() => {
    if (!file) {
      setPreview("");
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const close = () => {
    if (uploading.current) return;
    setOpen(false);
    setCamera(false);
    setFile(null);
  };
  const choose = (next: File) => {
    if (!next.type.startsWith("image/")) {
      toast({ title: t("retail.retailQuickPhotoButton.chooseAnImageFile"), variant: "destructive" });
      return;
    }
    setFile(next);
    setCamera(false);
  };
  // Request the OS capture interface synchronously from the user's click.
  // Mobile browsers can open their native camera; desktop browsers may show a file picker.
  const takePhoto = () => {
    setCamera(false);
    nativeCamera.current?.click();
  };
  const canUseWebcam = typeof navigator !== "undefined" && typeof navigator.mediaDevices?.getUserMedia === "function";
  const openWebcam = () => {
    if (!canUseWebcam) return;
    setCameraAttempt((attempt) => attempt + 1);
    setCamera(true);
  };
  const addPhoto = async () => {
    if (uploading.current || unavailable || !file || !variant || variant.imageUrls.length >= MAX_VARIANT_IMAGES) return;
    uploading.current = true;
    setBusy(true);
    try {
      const url = await uploadRetailPhoto(file);
      const match = /^\/api\/retail\/media\/(\d+)$/.exec(url);
      const fileId = Number(match?.[1]);
      if (!Number.isSafeInteger(fileId) || fileId <= 0) throw new Error("Invalid uploaded image reference");
      await apiRequest("PATCH", `/api/retail/products/${product.id}`, {
        appendPhoto: { variantId: variant.id, fileId, makeMain: main },
      });
      setOpen(false);
      setCamera(false);
      setFile(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["retail-products"] }),
        queryClient.invalidateQueries({ queryKey: ["retail-catalog-navigation"] }),
        queryClient.invalidateQueries({ queryKey: ["retail-catalog-facets"] }),
        queryClient.invalidateQueries({ queryKey: ["retail-product"] }),
        queryClient.invalidateQueries({ queryKey: ["retail-pos-items"] }),
      ]);
      toast({ title: t("retail.retailQuickPhotoButton.photoAdded") });
    } catch (error) {
      toast({
        title: t("retail.retailQuickPhotoButton.couldNotAddPhoto"),
        description: (error as Error).message,
        variant: "destructive",
      });
    } finally {
      uploading.current = false;
      setBusy(false);
    }
  };

  return (
    <>
      {/* The shared Button elevation utility sets position: relative. Keep the
          absolute placement on an independent wrapper, outside that utility. */}
      <span
        data-testid="retail-photo-action"
        data-placement={placement}
        className={cn(
          "inline-flex shrink-0 items-center justify-center",
          placement === "overlay" ? "absolute right-2 top-2 z-20" : "self-center"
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
          title={unavailable ?? "Take or upload photo"}
          onClick={() => {
            setVariantId(available[0]?.id ?? null);
            setMain(true);
            setOpen(true);
          }}
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-5 w-5" />}
        </Button>
      </span>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!next) close();
        }}
      >
        <DialogContent
          className="flex min-w-0 flex-col gap-3 overflow-hidden sm:max-w-lg"
          data-testid="retail-quick-photo-dialog"
        >
          <DialogHeader className="shrink-0">
            <DialogTitle>{t("retail.retailQuickPhotoButton.addProductPhoto")}</DialogTitle>
            <DialogDescription>
              {product.brand.name} · {product.category || product.name}
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="min-w-0 flex-1 space-y-3 overflow-x-hidden">
            <label className="block space-y-1 text-sm">
              <span>{t("retail.retailQuickPhotoButton.colorSize")}</span>
              <select
                aria-label={t("retail.retailQuickPhotoButton.photoVariant")}
                value={variantId ?? ""}
                disabled={busy || camera || variants.length === 1}
                className="block h-10 w-full rounded-md border bg-background px-2"
                onChange={(event) => setVariantId(Number(event.target.value))}
              >
                {variants.map((row) => (
                  <option key={row.id} value={row.id} disabled={row.imageUrls.length >= MAX_VARIANT_IMAGES}>
                    {row.color} / {row.size} ({row.imageUrls.length}/{MAX_VARIANT_IMAGES})
                  </option>
                ))}
              </select>
            </label>
            <input
              ref={input}
              type="file"
              accept="image/*"
              className="hidden"
              aria-label={t("retail.retailQuickPhotoButton.chooseVariantPhoto")}
              onChange={(event) => {
                const chosen = event.currentTarget.files?.[0];
                if (chosen) choose(chosen);
                event.currentTarget.value = "";
              }}
            />
            <input
              ref={nativeCamera}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              aria-label={t("retail.retailQuickPhotoButton.captureVariantPhoto")}
              onChange={(event) => {
                const chosen = event.currentTarget.files?.[0];
                if (chosen) choose(chosen);
                event.currentTarget.value = "";
              }}
            />
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                className="min-w-0 whitespace-normal"
                onClick={takePhoto}
              >
                <Camera className="mr-2 h-4 w-4 shrink-0" /> {t("retail.retailQuickPhotoButton.takePhoto")}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                className="min-w-0 whitespace-normal"
                onClick={() => {
                  setCamera(false);
                  input.current?.click();
                }}
              >
                <Upload className="mr-2 h-4 w-4 shrink-0" /> {t("retail.retailQuickPhotoButton.uploadPhoto")}
              </Button>
            </div>
            {canUseWebcam && !camera && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={busy}
                className="w-full justify-center gap-2 text-muted-foreground"
                onClick={openWebcam}
              >
                <Webcam className="h-4 w-4 shrink-0" /> {t("retail.retailQuickPhotoButton.useWebcam")}
              </Button>
            )}
            {camera ? (
              <RetailPhotoCamera key={cameraAttempt} onCapture={choose} onFallback={takePhoto} />
            ) : preview ? (
              <img
                src={preview}
                alt={t("retail.retailQuickPhotoButton.newProductPhotoPreview")}
                className="aspect-[4/3] max-h-[40dvh] w-full rounded-lg bg-muted object-contain object-center"
              />
            ) : null}
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={main} disabled={busy} onCheckedChange={(value) => setMain(value === true)} />
              {t("retail.retailQuickPhotoButton.useAsMainVariantPhoto")}
            </label>
          </DialogBody>
          <DialogFooter className="shrink-0">
            <Button type="button" variant="outline" disabled={busy} onClick={close}>
              {t("retail.retailQuickPhotoButton.cancel")}
            </Button>
            <Button
              type="button"
              disabled={
                busy || camera || !file || !variant || !!unavailable || variant.imageUrls.length >= MAX_VARIANT_IMAGES
              }
              onClick={() => void addPhoto()}
            >
              {busy ? "Saving…" : "Save photo"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
