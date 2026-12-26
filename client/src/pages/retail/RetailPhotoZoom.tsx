import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { ImageIcon, ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { retailImageDisplayUrl } from "@/lib/retailImageUrl";
import { cn } from "@/lib/utils";
import {
  boundPhotoView,
  fitPhoto,
  FIT_PHOTO,
  MAX_PHOTO_ZOOM,
  zoomPhoto,
  type PhotoPoint,
  type PhotoSize,
} from "./retailPhotoZoomGeometry";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";

const ZERO = { x: 0, y: 0 };
const EMPTY_SIZE = { width: 0, height: 0 };
const distance = (a: PhotoPoint, b: PhotoPoint) => Math.hypot(a.x - b.x, a.y - b.y);
const midpoint = (a: PhotoPoint, b: PhotoPoint) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const relativePoint = (point: PhotoPoint, element: HTMLElement): PhotoPoint => {
  const rect = element.getBoundingClientRect();
  return { x: point.x - rect.left - rect.width / 2, y: point.y - rect.top - rect.height / 2 };
};

interface RetailPhotoZoomProps {
  src: string;
  alt: string;
  position: string;
  children?: ReactNode;
}

/** The viewer is keyed by photo identity so each photo starts fitted and centered. */
export function RetailPhotoZoom({ src, alt, position, children }: RetailPhotoZoomProps) {
  const { t } = useModuleTranslation(retailCatalog);

  const viewportRef = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, PhotoPoint>());
  const [viewport, setViewport] = useState<PhotoSize>(EMPTY_SIZE);
  const [image, setImage] = useState<PhotoSize>(EMPTY_SIZE);
  const [failed, setFailed] = useState(false);
  const [view, setView] = useState(FIT_PHOTO);
  const fitted = useMemo(() => fitPhoto(viewport, image), [viewport, image]);
  const bounded = boundPhotoView(view, viewport, fitted);
  const ready = !failed && fitted.width > 0 && fitted.height > 0;
  const zoomed = bounded.scale > 1;

  useEffect(() => {
    const element = viewportRef.current;
    if (!element) return;
    const measure = () => setViewport({ width: element.clientWidth, height: element.clientHeight });
    measure();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    setView((previous) => boundPhotoView(previous, viewport, fitted));
  }, [viewport, fitted]);

  useEffect(() => {
    const element = viewportRef.current;
    if (!element || !ready) return;
    const wheel = (event: WheelEvent) => {
      if (event.deltaY === 0) return;
      event.preventDefault();
      const anchor = relativePoint({ x: event.clientX, y: event.clientY }, element);
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewport.height : 1);
      setView((previous) =>
        zoomPhoto(previous, previous.scale * Math.exp(-delta * 0.002), anchor, ZERO, viewport, fitted)
      );
    };
    element.addEventListener("wheel", wheel, { passive: false });
    return () => element.removeEventListener("wheel", wheel);
  }, [ready, viewport, fitted]);

  const stepZoom = (amount: number) => {
    if (!ready) return;
    setView((previous) => zoomPhoto(previous, previous.scale + amount, ZERO, ZERO, viewport, fitted));
  };

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!ready || (event.pointerType === "mouse" && event.button !== 0) || pointers.current.size >= 2) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const previous = pointers.current.get(event.pointerId);
    if (!previous) return;
    const next = { x: event.clientX, y: event.clientY };
    const other = [...pointers.current.entries()].find(([id]) => id !== event.pointerId)?.[1];
    pointers.current.set(event.pointerId, next);
    if (other) {
      const before = midpoint(previous, other);
      const after = midpoint(next, other);
      const anchor = relativePoint(before, event.currentTarget);
      const movement = { x: after.x - before.x, y: after.y - before.y };
      const ratio = distance(next, other) / Math.max(1, distance(previous, other));
      setView((current) => zoomPhoto(current, current.scale * ratio, anchor, movement, viewport, fitted));
    } else {
      setView((current) =>
        boundPhotoView(
          { ...current, x: current.x + next.x - previous.x, y: current.y + next.y - previous.y },
          viewport,
          fitted
        )
      );
    }
  };

  const endPointer = (event: PointerEvent<HTMLDivElement>) => {
    pointers.current.delete(event.pointerId);
  };
  const handleKeys = (event: KeyboardEvent<HTMLDivElement>) => {
    const matchesReadyEventAltKey = () => !ready || event.altKey || event.ctrlKey || event.metaKey;
    if (matchesReadyEventAltKey()) return;
    const step = panSteps.get(event.key);
    if (event.key === "+" || event.key === "=") stepZoom(0.5);
    else if (event.key === "-") stepZoom(-0.5);
    else if (event.key === "0") setView(FIT_PHOTO);
    else if (zoomed && step) {
      const [dx, dy] = step;
      setView((current) => boundPhotoView({ ...current, x: current.x + dx, y: current.y + dy }, viewport, fitted));
    } else return;
    event.preventDefault();
    event.stopPropagation();
  };

  return (
    <>
      <PhotoZoomToolbar
        bounded={bounded}
        position={position}
        ready={ready}
        setView={setView}
        stepZoom={stepZoom}
        zoomed={zoomed}
      />
      <div className="relative h-[min(62dvh,700px)] min-h-0 w-full flex-auto overflow-hidden rounded-xl border border-border/70 bg-muted/20">
        <div
          ref={viewportRef}
          role="group"
          data-date-navigation-ignore=""
          tabIndex={0}
          aria-label={t("retail.retailPhotoZoom.photoViewerUsePlusAndMinus")}
          className={cn(
            "absolute inset-0 flex touch-none select-none items-center justify-center overflow-hidden overscroll-contain focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
            zoomed ? "cursor-grab active:cursor-grabbing" : ready && "cursor-zoom-in"
          )}
          onKeyDown={handleKeys}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={endPointer}
          onPointerCancel={endPointer}
          onLostPointerCapture={endPointer}
          onDoubleClick={(event) => {
            if (!ready) return;
            const anchor = relativePoint({ x: event.clientX, y: event.clientY }, event.currentTarget);
            setView((current) => zoomPhoto(current, current.scale > 1 ? 1 : 2, anchor, ZERO, viewport, fitted));
          }}
          data-testid="retail-photo-zoom-viewport"
        >
          {failed ? (
            <div className="flex flex-col items-center gap-2 text-muted-foreground">
              <ImageIcon className="h-8 w-8" aria-hidden="true" />
              <span>{t("retail.retailPhotoZoom.photoUnavailable")}</span>
            </div>
          ) : (
            <img
              src={retailImageDisplayUrl(src, false)}
              alt={alt}
              draggable={false}
              decoding="async"
              onLoad={(event) =>
                setImage({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })
              }
              onError={() => setFailed(true)}
              className="pointer-events-none max-h-full max-w-full shrink-0 rounded-lg object-contain"
              style={{
                width: ready ? fitted.width : undefined,
                height: ready ? fitted.height : undefined,
                transform: `translate(${bounded.x}px, ${bounded.y}px) scale(${bounded.scale})`,
              }}
            />
          )}
        </div>
        {children}
      </div>
      <p className="shrink-0 text-center text-xs text-muted-foreground">
        {zoomed ? t("retail.dragToMoveThe") : t("retail.scrollOrPinchTo")}
      </p>
    </>
  );
}

const panSteps = new Map<string, [number, number]>([
  ["ArrowLeft", [64, 0]],
  ["ArrowRight", [-64, 0]],
  ["ArrowUp", [0, 64]],
  ["ArrowDown", [0, -64]],
]);

function PhotoZoomToolbar({
  bounded,
  position,
  ready,
  setView,
  stepZoom,
  zoomed,
}: {
  bounded: { scale: number };
  position: string;
  ready: boolean;
  setView: (view: typeof FIT_PHOTO) => void;
  stepZoom: (amount: number) => void;
  zoomed: boolean;
}) {
  const { t } = useModuleTranslation(retailCatalog);
  return (
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
      <span className="rounded-full bg-muted px-3 py-1 text-xs font-medium text-muted-foreground" aria-live="polite">
        {position}
      </span>
      <div
        className="flex items-center gap-1.5"
        role="group"
        data-date-navigation-ignore=""
        aria-label={t("retail.retailPhotoZoom.photoZoomControls")}
      >
        <Button
          type="button"
          size="icon"
          variant="outline"
          className="h-10 w-10"
          onClick={() => stepZoom(-0.5)}
          disabled={!ready || !zoomed}
          aria-label={t("retail.retailPhotoZoom.zoomOutPhoto")}
        >
          <ZoomOut className="h-4 w-4" />
        </Button>
        <span
          className="min-w-12 text-center text-xs tabular-nums"
          aria-label={t("retail.retailPhotoZoom.zoomLevel")}
          aria-live="polite"
        >
          {Math.round(bounded.scale * 100)}%
        </span>
        <Button
          type="button"
          size="icon"
          variant="outline"
          className="h-10 w-10"
          onClick={() => stepZoom(0.5)}
          disabled={!ready || bounded.scale >= MAX_PHOTO_ZOOM}
          aria-label={t("retail.retailPhotoZoom.zoomInPhoto")}
        >
          <ZoomIn className="h-4 w-4" />
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-10"
          onClick={() => setView(FIT_PHOTO)}
          disabled={!ready || !zoomed}
        >
          {t("retail.retailPhotoZoom.fitPhoto")}
        </Button>
      </div>
    </div>
  );
}
