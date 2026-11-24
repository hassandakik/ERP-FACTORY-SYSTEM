// Extracted from ./remote-mouse-control-policy.ts
import {
  FRAME_POINT_EDGE_SLOP_PX,
  coerceRemoteMouseFrameViewport,
  finitePositive,
  getRemoteMouseViewportMetrics,
  isUsableRemoteMouseViewport,
  type RemoteMouseFramePointMapping,
  type RemoteMouseFrameViewport,
} from "./getRemoteMouseFrameContentBox";

function finiteCoordinate(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1;
}

/**
 * The single mapping every command type goes through: pointer display, click
 * hit testing, and scroll anchoring all land on the same pixel.
 *
 * - No usable snapshot (legacy controllers, pointer moves): the normalized
 *   point is already expressed against the live viewport.
 * - With a snapshot: the point is translated frame → document → live
 *   viewport, so viewport drift moves the point with the content instead of
 *   invalidating it.
 */
export function mapRemoteMouseFramePoint(
  x: number,
  y: number,
  frame: RemoteMouseFrameViewport | null | undefined,
  view: Window = window
): RemoteMouseFramePointMapping | null {
  if (!finiteCoordinate(x) || !finiteCoordinate(y)) return null;
  if (!isUsableRemoteMouseViewport(view)) return null;
  const live = getRemoteMouseViewportMetrics(view);
  const captured = coerceRemoteMouseFrameViewport(frame);

  if (!captured) {
    return {
      clientX: Math.max(0, Math.min(live.width - 1, x * live.width)),
      clientY: Math.max(0, Math.min(live.height - 1, y * live.height)),
      onScreen: true,
    };
  }

  const documentX = captured.scrollX + x * captured.width;
  const documentY = captured.scrollY + y * captured.height;
  const unclampedX = documentX - live.scrollX;
  const unclampedY = documentY - live.scrollY;
  return {
    clientX: Math.max(0, Math.min(live.width - 1, unclampedX)),
    clientY: Math.max(0, Math.min(live.height - 1, unclampedY)),
    onScreen:
      unclampedX >= -FRAME_POINT_EDGE_SLOP_PX &&
      unclampedX <= live.width - 1 + FRAME_POINT_EDGE_SLOP_PX &&
      unclampedY >= -FRAME_POINT_EDGE_SLOP_PX &&
      unclampedY <= live.height - 1 + FRAME_POINT_EDGE_SLOP_PX,
  };
}

function finiteFrameNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/**
 * Reads the captured-frame snapshot the viewer stamps onto the displayed
 * screen image (`data-frame-viewport-*`). Returns undefined when the image
 * carries no snapshot (legacy frame) so the command falls back to the
 * live-viewport mapping instead of failing.
 */
export function parseFrameViewportFromDataset(dataset: DOMStringMap): RemoteMouseFrameViewport | undefined {
  const width = finiteFrameNumber(
    dataset.frameViewportWidth !== undefined && dataset.frameViewportWidth !== ""
      ? Number(dataset.frameViewportWidth)
      : NaN
  );
  const height = finiteFrameNumber(
    dataset.frameViewportHeight !== undefined && dataset.frameViewportHeight !== ""
      ? Number(dataset.frameViewportHeight)
      : NaN
  );
  const scrollX = finiteFrameNumber(
    dataset.frameViewportScrollX !== undefined && dataset.frameViewportScrollX !== ""
      ? Number(dataset.frameViewportScrollX)
      : NaN
  );
  const scrollY = finiteFrameNumber(
    dataset.frameViewportScrollY !== undefined && dataset.frameViewportScrollY !== ""
      ? Number(dataset.frameViewportScrollY)
      : NaN
  );
  const visualScale = finiteFrameNumber(
    dataset.frameViewportVisualScale !== undefined && dataset.frameViewportVisualScale !== ""
      ? Number(dataset.frameViewportVisualScale)
      : NaN
  );
  if (width === null || height === null || scrollX === null || scrollY === null || visualScale === null) {
    return undefined;
  }
  return { width, height, scrollX, scrollY, visualScale };
}

export const REMOTE_WHEEL_DELTA_MODE_LINE = 1;

export const REMOTE_WHEEL_DELTA_MODE_PAGE = 2;

/**
 * Approximate CSS pixels per wheel line. Line-mode controllers (Firefox)
 * report ~3 lines per notch; 40 px/line restores the ~120 px per notch that
 * pixel-mode browsers scroll, matching the widely used normalize-wheel
 * heuristic.
 */
export const REMOTE_WHEEL_LINE_HEIGHT_PX = 40;

export const REMOTE_WHEEL_FALLBACK_PAGE_WIDTH_PX = 1024;

export const REMOTE_WHEEL_FALLBACK_PAGE_HEIGHT_PX = 768;

/**
 * Wheel deltas are only pixels when `deltaMode` is `DOM_DELTA_PIXEL`.
 * Line-mode events (Firefox: ~3 per notch) and page-mode events would
 * otherwise be forwarded raw and scroll 1–3 px — i.e. no visible scrolling
 * at all. Normalization happens on the controller, where the event and its
 * units live; the target only ever receives pixels.
 *
 * Page-mode deltas are scaled by the target's page size, taken from the
 * captured frame viewport the controller is looking at.
 */
export function normalizeRemoteWheelDelta(
  deltaX: number,
  deltaY: number,
  deltaMode: number,
  pageWidth?: number,
  pageHeight?: number
): { deltaX: number; deltaY: number } {
  const safeDeltaX = Number.isFinite(deltaX) ? deltaX : 0;
  const safeDeltaY = Number.isFinite(deltaY) ? deltaY : 0;
  if (deltaMode === REMOTE_WHEEL_DELTA_MODE_LINE) {
    return {
      deltaX: safeDeltaX * REMOTE_WHEEL_LINE_HEIGHT_PX,
      deltaY: safeDeltaY * REMOTE_WHEEL_LINE_HEIGHT_PX,
    };
  }
  if (deltaMode === REMOTE_WHEEL_DELTA_MODE_PAGE) {
    return {
      deltaX: safeDeltaX * finitePositive(pageWidth, REMOTE_WHEEL_FALLBACK_PAGE_WIDTH_PX),
      deltaY: safeDeltaY * finitePositive(pageHeight, REMOTE_WHEEL_FALLBACK_PAGE_HEIGHT_PX),
    };
  }
  return { deltaX: safeDeltaX, deltaY: safeDeltaY };
}
