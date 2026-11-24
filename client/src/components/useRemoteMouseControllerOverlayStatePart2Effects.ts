// Extracted from ./useRemoteMouseControllerOverlayStatePart2.ts
import { useEffect } from "react";
import {
  normalizeRemoteMousePoint,
  normalizeRemoteWheelDelta,
  parseFrameViewportFromDataset,
  type RemoteMouseFrameSize,
} from "@/hooks/remote-mouse-control-policy";
import {
  POINTER_COALESCE_MS,
  SCROLL_COALESCE_MS,
  useRemoteMouseControllerOverlayStatePart1,
  type MouseCommandPayload,
} from "./useRemoteMouseControllerOverlayStatePart1";

type OverlayStatePart1 = Awaited<ReturnType<typeof useRemoteMouseControllerOverlayStatePart1>>;

export function useRemoteMouseControllerOverlayStatePart2Effects({
  controlEnabled,
  enqueueOrderedCommand,
  flushPointer,
  flushScroll,
  pointerLatestRef,
  pointerTimerRef,
  portalHost,
  screenImage,
  scrollPendingRef,
  scrollTimerRef,
  sessionTargetUserId,
  setScreenImage,
}: Pick<
  OverlayStatePart1,
  | "controlEnabled"
  | "pointerLatestRef"
  | "pointerTimerRef"
  | "portalHost"
  | "screenImage"
  | "scrollPendingRef"
  | "scrollTimerRef"
  | "sessionTargetUserId"
  | "setScreenImage"
> & {
  enqueueOrderedCommand: (payload: MouseCommandPayload) => void;
  flushPointer: () => void;
  flushScroll: () => void;
}) {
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

  useEffect(() => {
    if (!controlEnabled) return;
    const image = screenImage;
    if (!image) return;
    image.style.cursor = "crosshair";
    image.style.touchAction = "none";

    const pointFromEvent = (clientX: number, clientY: number) => {
      const frameSize: RemoteMouseFrameSize | null =
        image.naturalWidth > 0 && image.naturalHeight > 0
          ? { width: image.naturalWidth, height: image.naturalHeight }
          : (() => {
              const frame = parseFrameViewportFromDataset(image.dataset);
              return frame ? { width: frame.width, height: frame.height } : null;
            })();
      return normalizeRemoteMousePoint(clientX, clientY, image.getBoundingClientRect(), frameSize);
    };

    const onPointerMove = (event: PointerEvent) => {
      const point = pointFromEvent(event.clientX, event.clientY);
      if (!point) return;
      pointerLatestRef.current = point;
      if (pointerTimerRef.current === null)
        pointerTimerRef.current = window.setTimeout(flushPointer, POINTER_COALESCE_MS);
    };
    const onClick = (event: MouseEvent) => {
      if (event.button !== 0) return;
      const point = pointFromEvent(event.clientX, event.clientY);
      if (!point) return;
      event.preventDefault();
      event.stopPropagation();
      pointerLatestRef.current = null;
      if (pointerTimerRef.current !== null) window.clearTimeout(pointerTimerRef.current);
      pointerTimerRef.current = null;
      enqueueOrderedCommand({ type: "click", ...point });
    };
    const onWheel = (event: WheelEvent) => {
      const point = pointFromEvent(event.clientX, event.clientY);
      if (!point) return;
      event.preventDefault();
      event.stopPropagation();
      const frame = parseFrameViewportFromDataset(image.dataset);
      const delta = normalizeRemoteWheelDelta(event.deltaX, event.deltaY, event.deltaMode, frame?.width, frame?.height);
      const previous = scrollPendingRef.current;
      scrollPendingRef.current = {
        ...point,
        deltaX: Math.max(-1200, Math.min(1200, (previous?.deltaX ?? 0) + delta.deltaX)),
        deltaY: Math.max(-1200, Math.min(1200, (previous?.deltaY ?? 0) + delta.deltaY)),
      };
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
