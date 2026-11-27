// Extracted from ./screen-feed-binary-transport.ts
import { encodeRemoteSupportBinaryPacket, type RemoteSupportFrameHeader } from "@shared/remoteSupportTransport";

export interface ScreenFeedBinaryFrame {
  header: RemoteSupportFrameHeader;
  jpeg: Uint8Array;
}

export type FrameListener = (frame: ScreenFeedBinaryFrame) => void;
export type StatusListener = (message: Record<string, unknown>) => void;

export interface ViewerBinding {
  userId: string;
  tabId: string;
}

export interface LegacyScreenFramePayload {
  dataUrl?: unknown;
  capturedAt?: unknown;
  clientCapturedAt?: unknown;
  tabId?: unknown;
  clicks?: unknown;
  cursor?: unknown;
  viewport?: unknown;
  capture?: unknown;
  captureFailure?: unknown;
}

export const FALLBACK_ENCODE_ERROR_CODE = "screen_feed_fallback_encode_failed";

export function targetUrl(): string {
  const configured = (import.meta.env?.VITE_WS_URL as string) || "";
  if (configured) return configured;
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}/ws`;
}

export function objectRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

export function normalizedViewerBinding(message: Record<string, unknown>): ViewerBinding | null {
  if (message.type !== "screen-feed:viewer-bind") return null;
  const userId = typeof message.userId === "string" ? message.userId.trim().slice(0, 128) : "";
  const tabId = typeof message.tabId === "string" ? message.tabId.trim().slice(0, 160) : "";
  return userId && tabId ? { userId, tabId } : null;
}

export function bindingKey(binding: ViewerBinding | null): string {
  return binding ? `${binding.userId}:${binding.tabId}` : "";
}

export function legacyDataUrlToBytes(value: unknown): Uint8Array | null {
  if (typeof value !== "string") return null;
  const comma = value.indexOf(",");
  if (comma <= 0) return null;
  const prefix = value.slice(0, comma).toLowerCase();
  if (!prefix.startsWith("data:image/jpeg") && !prefix.startsWith("data:image/jpg")) return null;
  if (!prefix.includes(";base64")) return null;
  try {
    const binary = window.atob(value.slice(comma + 1));
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return bytes;
  } catch {
    return null;
  }
}

export function legacyScreenFeedFrame(
  binding: ViewerBinding,
  payload: LegacyScreenFramePayload
): ScreenFeedBinaryFrame | null {
  const jpeg = legacyDataUrlToBytes(payload.dataUrl);
  if (!jpeg) return null;
  const capturedAt =
    typeof payload.clientCapturedAt === "string" && payload.clientCapturedAt
      ? payload.clientCapturedAt
      : typeof payload.capturedAt === "string" && payload.capturedAt
        ? payload.capturedAt
        : new Date().toISOString();
  return {
    header: {
      type: "screen-feed-frame",
      version: 1,
      tabId: binding.tabId,
      capturedAt,
      metadata: {
        clicks: Array.isArray(payload.clicks) ? payload.clicks : [],
        cursor: objectRecord(payload.cursor),
        viewport: objectRecord(payload.viewport),
        capture: objectRecord(payload.capture),
        transport: "http-fallback",
      },
    },
    jpeg,
  };
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error(FALLBACK_ENCODE_ERROR_CODE));
    reader.onload = () => {
      if (typeof reader.result !== "string") {
        reject(new Error(FALLBACK_ENCODE_ERROR_CODE));
        return;
      }
      resolve(reader.result);
    };
    reader.readAsDataURL(blob);
  });
}

export async function sendScreenFeedHttpFallback(header: RemoteSupportFrameHeader, jpeg: Blob): Promise<boolean> {
  const metadata = header.metadata ?? {};
  const response = await fetch("/api/screen-feed", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      tabId: header.tabId,
      dataUrl: await blobToDataUrl(jpeg),
      clicks: Array.isArray(metadata.clicks) ? metadata.clicks : [],
      cursor: objectRecord(metadata.cursor),
      viewport: objectRecord(metadata.viewport),
      capture: objectRecord(metadata.capture),
      clientCapturedAt: header.capturedAt,
    }),
  });
  return response.ok;
}

export function fetchViewerFallback(
  binding: ViewerBinding,
  viewerPollEtag: string | null,
  signal: AbortSignal
): Promise<Response> {
  const headers: Record<string, string> = {};
  if (viewerPollEtag) headers["If-None-Match"] = viewerPollEtag;
  return fetch(`/api/screen-feed/${encodeURIComponent(binding.userId)}?tabId=${encodeURIComponent(binding.tabId)}`, {
    method: "GET",
    credentials: "include",
    headers,
    signal,
    cache: "no-store",
  });
}

export function viewerRenderedMessage(binding: ViewerBinding, capturedAt: string): string {
  return JSON.stringify({
    type: "screen-feed:viewer-rendered",
    userId: binding.userId,
    tabId: binding.tabId,
    capturedAt,
    viewerRenderedAt: Date.now(),
  });
}

export function encodeScreenFeedPacket(header: RemoteSupportFrameHeader, bytes: Uint8Array): ArrayBuffer {
  const packet = encodeRemoteSupportBinaryPacket(header, bytes);
  return packet.buffer.slice(packet.byteOffset, packet.byteOffset + packet.byteLength) as ArrayBuffer;
}
