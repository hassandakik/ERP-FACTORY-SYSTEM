// Extracted from ./useRemoteMouseCommandQueue.ts
import { useEffect, type RefObject } from "react";
import {
  normalizeRemoteMousePoint,
  normalizeRemoteWheelDelta,
  parseFrameViewportFromDataset,
  type RemoteMouseFrameSize,
} from "@/hooks/remote-mouse-control-policy";
import {
  POINTER_COALESCE_MS,
  SCROLL_COALESCE_MS,
  type MouseCommandPayload,
  type useRemoteMouseControlSession,
} from "./useRemoteMouseControlSession";

type MouseSession = Awaited<ReturnType<typeof useRemoteMouseControlSession>>;

/** Track the screen-feed image inside this session's watch dialog. */
export function useRemoteScreenImageSync({
  portalHost,
  sessionTargetUserId,
  setScreenImage,
}: Pick<MouseSession, "portalHost" | "sessionTargetUserId" | "setScreenImage">) {
  useEffect(() => {
    if (!sessionTargetUserId || !portalHost) {
      setScreenImage(null);
      return;
    }
    const dialog = portalHost.closest<HTMLElement>("[data-testid='dialog-watch-user']");
    if (!dialog || dialog.dataset.watchedUserId !== sessionTargetUserId) {
      setScreenImage(null);
      return;
    }
    const syncImage = () => {
      const next = dialog.querySelector<HTMLImageElement>("[data-testid='img-screen-feed']");
      setScreenImage((current) => (current === next ? current : next));
    };
    syncImage();
    const observer = new MutationObserver(syncImage);
    observer.observe(dialog, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      setScreenImage(null);
    };
  }, [portalHost, sessionTargetUserId, setScreenImage]);
}

interface ScreenImageInputBindings {
  enqueueOrderedCommand: (payload: MouseCommandPayload) => void;
  flushPointer: () => void;
  flushScroll: () => void;
  pointerLatestRef: RefObject<{ x: number; y: number } | null>;
  pointerTimerRef: RefObject<number | null>;
  scrollPendingRef: RefObject<{ x: number; y: number; deltaX: number; deltaY: number } | null>;
  scrollTimerRef: RefObject<number | null>;
}

function pointFromImageEvent(image: HTMLImageElement, clientX: number, clientY: number) {
  const frameSize: RemoteMouseFrameSize | null =
    image.naturalWidth > 0 && image.naturalHeight > 0
      ? { width: image.naturalWidth, height: image.naturalHeight }
      : (() => {
          const frame = parseFrameViewportFromDataset(image.dataset);
          return frame ? { width: frame.width, height: frame.height } : null;
        })();
  return normalizeRemoteMousePoint(clientX, clientY, image.getBoundingClientRect(), frameSize);
}

/** Wheel deltas accumulate (clamped to ±1200) until the scroll flush sends them. */
function accumulateWheel(image: HTMLImageElement, event: WheelEvent, bindings: ScreenImageInputBindings): boolean {
  const point = pointFromImageEvent(image, event.clientX, event.clientY);
  if (!point) return false;
  event.preventDefault();
  event.stopPropagation();
  const frame = parseFrameViewportFromDataset(image.dataset);
  const delta = normalizeRemoteWheelDelta(event.deltaX, event.deltaY, event.deltaMode, frame?.width, frame?.height);
  const previous = bindings.scrollPendingRef.current;
  bindings.scrollPendingRef.current = {
    ...point,
    deltaX: Math.max(-1200, Math.min(1200, (previous?.deltaX ?? 0) + delta.deltaX)),
    deltaY: Math.max(-1200, Math.min(1200, (previous?.deltaY ?? 0) + delta.deltaY)),
  };
  return true;
}

/** Turn pointer moves, primary clicks and wheel input on the image into remote commands; returns the teardown. */
function bindScreenImageInput(image: HTMLImageElement, bindings: ScreenImageInputBindings): () => void {
  const { enqueueOrderedCommand, flushPointer, flushScroll, pointerLatestRef, pointerTimerRef } = bindings;
  const { scrollPendingRef, scrollTimerRef } = bindings;
  image.style.cursor = "crosshair";
  image.style.touchAction = "none";

  const onPointerMove = (event: PointerEvent) => {
    const point = pointFromImageEvent(image, event.clientX, event.clientY);
    if (!point) return;
    pointerLatestRef.current = point;
    if (pointerTimerRef.current === null)
      pointerTimerRef.current = window.setTimeout(flushPointer, POINTER_COALESCE_MS);
  };
  const onClick = (event: MouseEvent) => {
    if (event.button !== 0) return;
    const point = pointFromImageEvent(image, event.clientX, event.clientY);
    if (!point) return;
    event.preventDefault();
    event.stopPropagation();
    pointerLatestRef.current = null;
    if (pointerTimerRef.current !== null) window.clearTimeout(pointerTimerRef.current);
    pointerTimerRef.current = null;
    enqueueOrderedCommand({ type: "click", ...point });
  };
  const onWheel = (event: WheelEvent) => {
    if (!accumulateWheel(image, event, bindings)) return;
    if (scrollTimerRef.current === null) scrollTimerRef.current = window.setTimeout(flushScroll, SCROLL_COALESCE_MS);
  };

  image.addEventListener("pointermove", onPointerMove);
  image.addEventListener("click", onClick, true);
  image.addEventListener("wheel", onWheel, { capture: true, passive: false });
  return () => {
    image.style.cursor = "";
    image.style.touchAction = "";
    image.removeEventListener("pointermove", onPointerMove);
    image.removeEventListener("click", onClick, true);
    image.removeEventListener("wheel", onWheel, true);
    pointerLatestRef.current = null;
    scrollPendingRef.current = null;
    if (pointerTimerRef.current !== null) window.clearTimeout(pointerTimerRef.current);
    if (scrollTimerRef.current !== null) window.clearTimeout(scrollTimerRef.current);
    pointerTimerRef.current = null;
    scrollTimerRef.current = null;
  };
}

/** While control is enabled, the screen image takes remote pointer, click and wheel input. */
export function useRemoteScreenImageInput({
  controlEnabled,
  enqueueOrderedCommand,
  flushPointer,
  flushScroll,
  screenImage,
  pointerLatestRef,
  pointerTimerRef,
  scrollPendingRef,
  scrollTimerRef,
}: ScreenImageInputBindings & Pick<MouseSession, "controlEnabled" | "screenImage">) {
  useEffect(() => {
    if (!controlEnabled) return;
    const image = screenImage;
    if (!image) return;
    return bindScreenImageInput(image, {
      enqueueOrderedCommand,
      flushPointer,
      flushScroll,
      pointerLatestRef,
      pointerTimerRef,
      scrollPendingRef,
      scrollTimerRef,
    });
  }, [
    controlEnabled,
    enqueueOrderedCommand,
    flushPointer,
    flushScroll,
    screenImage,
    pointerLatestRef,
    pointerTimerRef,
    scrollPendingRef,
    scrollTimerRef,
  ]);
}
