import { useEffect, useMemo, useState, type KeyboardEvent } from "react";
import { ChevronLeft, ChevronRight, ImageIcon, Images } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { retailImageDisplayUrl, normalizeRetailImageUrls } from "@/lib/retailImageUrl";
import { cn } from "@/lib/utils";
import type { RetailProduct } from "./retailInventoryTypes";
import { RetailPhotoZoom } from "./RetailPhotoZoom";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";

/** Product-level photos first, followed by every exact variant's additional photos. */
export function retailProductImageUrls(product: RetailProduct): string[] {
  return normalizeRetailImageUrls([
    ...(product.imageUrls ?? []),
    ...(product.variants ?? []).flatMap((variant) => variant.imageUrls ?? []),
  ]);
}

export function RetailImage({
  src,
  alt = "",
  className,
  thumbnail = true,
}: {
  src?: string | null;
  alt?: string;
  className?: string;
  thumbnail?: boolean;
}) {
  const { tNode } = useModuleTranslation(retailCatalog);

  const normalized = retailImageDisplayUrl(src, thumbnail);
  const [failed, setFailed] = useState(false);

  useEffect(() => setFailed(false), [normalized]);

  if (!normalized || failed) {
    return (
      <div className={cn("flex items-center justify-center bg-muted text-muted-foreground", className)}>
        <ImageIcon className="h-5 w-5" aria-hidden="true" />
        {alt && <span className="sr-only">{tNode("retail.retailProductImage.photoUnavailable", { alt })}</span>}
      </div>
    );
  }

  return (
    <img
      src={normalized}
      alt={alt}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className={cn("bg-muted object-cover", className)}
    />
  );
}

/** Lightweight cover photo for non-interactive contexts. */
export function ProductImage({ product, className }: { product: RetailProduct; className?: string }) {
  const sources = useMemo(() => retailProductImageUrls(product), [product]);
  const [sourceIndex, setSourceIndex] = useState(0);
  const sourceKey = sources.join("\n");

  useEffect(() => setSourceIndex(0), [sourceKey]);

  const src = sources[sourceIndex];
  if (!src) {
    return <RetailImage alt={product.name} className={className} />;
  }

  return (
    <img
      src={retailImageDisplayUrl(src, true)}
      alt={product.name}
      loading="lazy"
      decoding="async"
      onError={() => setSourceIndex((current) => current + 1)}
      className={cn("bg-muted object-cover", className)}
    />
  );
}

interface RetailPhotoGalleryProps {
  images: ReadonlyArray<string | null | undefined>;
  title: string;
  className?: string;
  imageClassName?: string;
}

/**
 * A single cover image opens the whole photo collection. The modal uses the
 * existing accessible Radix dialog, handles keyboard arrows, offers a thumbnail
 * filmstrip, and uses a fitted, centered zoom viewer with bounded panning.
 *
 * All media URLs use the existing company-agnostic retail media normalization.
 * No images or prices are modified by viewing the gallery.
 */
export function RetailPhotoGallery({
  images,
  title,
  className,
  imageClassName = "h-16 w-16 rounded-md border",
}: RetailPhotoGalleryProps) {
  const { t, tNode } = useModuleTranslation(retailCatalog);

  const sources = normalizeRetailImageUrls([...images]);
  const sourcesKey = sources.join("\n");
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);

  // Reset when the selected product changes or the dialog is opened again.
  useEffect(() => {
    if (open) {
      setIndex(0);
    }
  }, [open, sourcesKey]);

  const selectedIndex = Math.min(index, Math.max(0, sources.length - 1));
  const current = sources[selectedIndex];
  const hasMultiple = sources.length > 1;
  const show = (next: number) => {
    setIndex((next + sources.length) % sources.length);
  };

  const handleKeys = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!hasMultiple || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      const target = event.target as HTMLElement;
      if (target.closest("input, textarea, select, [contenteditable='true']")) return;
      event.preventDefault();
      event.stopPropagation();
      show(selectedIndex + (event.key === "ArrowRight" ? 1 : -1));
    }
  };

  if (!sources.length) {
    return <RetailImage alt={title} className={cn(imageClassName, className)} />;
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          className={cn(
            "group relative block shrink-0 overflow-hidden rounded-xl text-start shadow-sm transition-transform hover:scale-[1.015] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
            className
          )}
          aria-label={t("retail.retailProductImage.viewAllPhotosOf", { title: String(title) })}
          aria-haspopup="dialog"
          title={t("retail.retailProductImage.viewAllProductPhotos")}
          data-testid="retail-gallery-trigger"
        >
          <RetailImage src={sources[0]} alt={title} className={imageClassName} />
          <span className="absolute bottom-1 end-1 rounded-sm bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold text-white">
            <Images className="me-1 inline h-3 w-3" aria-hidden="true" />
            {sources.length}
          </span>
          <span className="sr-only">{t("retail.retailProductImage.openPhotoGallery")}</span>
        </button>
      </DialogTrigger>

      <DialogContent
        className="flex max-h-[94dvh] w-[96vw] max-w-6xl flex-col gap-2 overflow-hidden rounded-2xl border border-primary/30 bg-background p-3 shadow-2xl sm:gap-3 sm:p-5"
        onKeyDown={handleKeys}
        data-testid="retail-photo-gallery"
      >
        <DialogHeader className="border-b border-border/60 pb-3 pe-8">
          <DialogTitle className="text-xl font-bold tracking-tight" data-no-translate>
            {title}
          </DialogTitle>
          <DialogDescription>
            {tNode("retail.retailProductImage.photoOf", {
              value: selectedIndex + 1,
              count: sources.length,
              hasMultiple: hasMultiple && " Use left and right arrow keys to browse.",
            })}
          </DialogDescription>
        </DialogHeader>
        <RetailPhotoZoom
          key={`${sourcesKey}\n${selectedIndex}`}
          src={current}
          alt={t("retail.retailProductImage.photo", { title: String(title), value: String(selectedIndex + 1) })}
          position={`${selectedIndex + 1} / ${sources.length}`}
        >
          {hasMultiple && (
            <>
              <Button
                type="button"
                size="icon"
                variant="secondary"
                className="absolute start-2 top-1/2 z-10 h-11 w-11 -translate-y-1/2 rounded-full border bg-background/90 shadow-lg backdrop-blur-sm sm:start-3"
                onClick={() => show(selectedIndex - 1)}
                aria-label={t("retail.retailProductImage.previousPhoto")}
              >
                <ChevronLeft className="h-5 w-5 rtl:-scale-x-100" />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="secondary"
                className="absolute end-2 top-1/2 z-10 h-11 w-11 -translate-y-1/2 rounded-full border bg-background/90 shadow-lg backdrop-blur-sm sm:end-3"
                onClick={() => show(selectedIndex + 1)}
                aria-label={t("retail.retailProductImage.nextPhoto")}
              >
                <ChevronRight className="h-5 w-5 rtl:-scale-x-100" />
              </Button>
            </>
          )}
        </RetailPhotoZoom>
        {hasMultiple && (
          <div
            className="flex w-full shrink-0 justify-center gap-2 overflow-x-auto px-2 py-1"
            role="group"
            aria-label={t("retail.retailProductImage.chooseProductPhoto")}
          >
            {sources.map((src, photoIndex) => (
              <button
                key={src}
                type="button"
                onClick={() => show(photoIndex)}
                aria-label={t("retail.retailProductImage.showPhotoOf", {
                  value: String(photoIndex + 1),
                  count: String(sources.length),
                })}
                aria-current={photoIndex === selectedIndex ? "true" : undefined}
                className={cn(
                  "shrink-0 rounded-xl p-0.5 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  photoIndex === selectedIndex ? "ring-2 ring-primary" : "opacity-70 hover:opacity-100"
                )}
              >
                <RetailImage src={src} alt="" className="h-12 w-12 rounded-lg object-cover sm:h-16 sm:w-16" />
              </button>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function ProductImageGallery({
  product,
  className,
  imageClassName = "h-16 w-16 rounded-md border",
}: {
  product: RetailProduct;
  className?: string;
  imageClassName?: string;
}) {
  return (
    <RetailPhotoGallery
      images={retailProductImageUrls(product)}
      title={`${product.brand.name} · ${product.name}`}
      className={className}
      imageClassName={imageClassName}
    />
  );
}
