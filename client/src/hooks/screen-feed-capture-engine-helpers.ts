// Extracted from ./screen-feed-capture-engine.ts
import {
  CAPTURE_TIMEOUT_MS,
  FAST_CAPTURE_WIDTH,
  FAST_MAX_JPEG_BYTES,
  MAX_JPEG_BYTES,
  RETRY_CAPTURE_TIMEOUT_MS,
  STANDARD_CAPTURE_WIDTH,
  buildFallbackCanvas,
  buildHtml2CanvasOptions,
  errorMessage,
  prepareScrollableSnapshot,
  trace,
  tryCapture,
  type CaptureSource,
  type EncodedFrame,
} from "./screen-feed-capture-engineSanitizeClone";

async function withSafeCreatePattern<T>(fn: () => Promise<T>): Promise<T> {
  const original = CanvasRenderingContext2D.prototype.createPattern;
  CanvasRenderingContext2D.prototype.createPattern = function (
    image: CanvasImageSource,
    repetition: string | null
  ): CanvasPattern | null {
    try {
      return original.call(this, image, repetition);
    } catch {
      return null;
    }
  };
  try {
    return await fn();
  } finally {
    CanvasRenderingContext2D.prototype.createPattern = original;
  }
}

function resizeCanvas(source: HTMLCanvasElement, maxWidth: number): HTMLCanvasElement {
  if (source.width <= maxWidth) return source;
  const scale = maxWidth / source.width;
  const target = document.createElement("canvas");
  target.width = maxWidth;
  target.height = Math.max(1, Math.round(source.height * scale));
  const ctx = target.getContext("2d");
  if (!ctx) return source;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, target.width, target.height);
  return target;
}

function canvasToJpegBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
}

async function encodeFrame(canvas: HTMLCanvasElement, fast: boolean): Promise<EncodedFrame | null> {
  const maxWidth = fast ? FAST_CAPTURE_WIDTH : STANDARD_CAPTURE_WIDTH;
  const quality = fast ? 0.56 : 0.7;
  const limit = fast ? FAST_MAX_JPEG_BYTES : MAX_JPEG_BYTES;
  const candidate = resizeCanvas(canvas, maxWidth);
  const blob = await canvasToJpegBlob(candidate, quality);
  if (!blob || blob.type !== "image/jpeg" || blob.size <= 0 || blob.size > limit) return null;
  return { blob, canvas: candidate, quality };
}

interface EncodeOutcome {
  encoded: EncodedFrame | null;
  source: CaptureSource;
  failureReason?: string;
}

export async function encodeWithFallback(
  canvas: HTMLCanvasElement,
  fast: boolean,
  source: CaptureSource
): Promise<EncodeOutcome> {
  let reason: string;
  try {
    const encoded = await encodeFrame(canvas, fast);
    if (encoded) return { encoded, source };
    reason = "encode-invalid-or-oversized";
  } catch (error) {
    reason = errorMessage(error);
  }

  trace("encode-fallback", reason);
  try {
    const encoded = await encodeFrame(buildFallbackCanvas(reason), fast);
    if (encoded) return { encoded, source: "fallback", failureReason: reason };
  } catch (error) {
    reason = `${reason}; fallback: ${errorMessage(error)}`;
  }

  return { encoded: null, source: "fallback", failureReason: reason };
}

export async function runCaptureAttempt(
  scrollElements: Iterable<HTMLElement>,
  retry: boolean,
  recoverColors: boolean,
  fast: boolean
): Promise<HTMLCanvasElement> {
  const lease = prepareScrollableSnapshot(scrollElements);
  try {
    const options = buildHtml2CanvasOptions(lease.snapshot, recoverColors, fast);
    if (!retry) return await withSafeCreatePattern(() => tryCapture(options, CAPTURE_TIMEOUT_MS));
    return await withSafeCreatePattern(() =>
      tryCapture(
        {
          ...options,
          scale: Math.min(Number(options.scale) || 0.5, 0.5),
          imageTimeout: 700,
          foreignObjectRendering: false,
        },
        RETRY_CAPTURE_TIMEOUT_MS
      )
    );
  } finally {
    lease.restore();
  }
}
