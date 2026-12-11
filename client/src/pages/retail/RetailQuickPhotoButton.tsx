import { useRef, useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { RetailPhotoCamera } from "./RetailPhotoCamera";
import { MAX_VARIANT_IMAGES, type RetailProduct, type RetailVariant } from "./retailInventoryTypes";
import {
  appendVariantPhoto,
  HiddenImageInput,
  PhotoSourceButtons,
  PhotoVariantSelect,
  QuickPhotoFooter,
  QuickPhotoTrigger,
  refreshRetailPhotoQueries,
  useFilePreview,
  type Placement,
} from "./RetailQuickPhotoParts";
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
  placement?: Placement;
  className?: string;
}) {
  const { t } = useModuleTranslation(retailCatalog);

  const input = useRef<HTMLInputElement>(null);
  const nativeCamera = useRef<HTMLInputElement>(null);
  const uploading = useRef(false);
  const [open, setOpen] = useState(false);
  const [variantId, setVariantId] = useState<number | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const preview = useFilePreview(file);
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
      await appendVariantPhoto(product.id, variant.id, file, main);
      setOpen(false);
      setCamera(false);
      setFile(null);
      await refreshRetailPhotoQueries();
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
      <QuickPhotoTrigger
        placement={placement}
        className={className}
        busy={busy}
        unavailable={unavailable}
        onOpen={() => {
          setVariantId(available[0]?.id ?? null);
          setMain(true);
          setOpen(true);
        }}
      />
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
            <PhotoVariantSelect
              variants={variants}
              variantId={variantId}
              disabled={busy || camera || variants.length === 1}
              onChange={setVariantId}
            />
            <HiddenImageInput
              inputRef={input}
              label={t("retail.retailQuickPhotoButton.chooseVariantPhoto")}
              onChoose={choose}
            />
            <HiddenImageInput
              inputRef={nativeCamera}
              capture="environment"
              label={t("retail.retailQuickPhotoButton.captureVariantPhoto")}
              onChoose={choose}
            />
            <PhotoSourceButtons
              busy={busy}
              showWebcam={canUseWebcam && !camera}
              onTakePhoto={takePhoto}
              onUpload={() => {
                setCamera(false);
                input.current?.click();
              }}
              onWebcam={openWebcam}
            />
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
          <QuickPhotoFooter
            busy={busy}
            saveDisabled={
              busy || camera || !file || !variant || !!unavailable || variant.imageUrls.length >= MAX_VARIANT_IMAGES
            }
            onCancel={close}
            onSave={() => void addPhoto()}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}
