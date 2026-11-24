import { decodeRemoteSupportBinaryPacket, type RemoteSupportFrameHeader } from "@shared/remoteSupportTransport";
import {
  bindingKey,
  encodeScreenFeedPacket,
  fetchViewerFallback,
  legacyScreenFeedFrame,
  normalizedViewerBinding,
  objectRecord,
  sendScreenFeedHttpFallback,
  targetUrl,
  type FrameListener,
  type LegacyScreenFramePayload,
  type ScreenFeedBinaryFrame,
  type StatusListener,
  type ViewerBinding,
  viewerRenderedMessage,
} from "./screen-feed-binary-transport-helpers";

export type { ScreenFeedBinaryFrame } from "./screen-feed-binary-transport-helpers";

const VIEWER_FALLBACK_POLL_MS = 1200;
const VIEWER_FALLBACK_ERROR_POLL_MS = 2500;
const frameListeners = new Set<FrameListener>();
const statusListeners = new Set<StatusListener>();
let socket: WebSocket | null = null;
let ready = false;
let reconnectTimer: number | null = null;
let refs = 0;
let viewerBinding: ViewerBinding | null = null;
let viewerPollTimer: number | null = null;
let viewerPollAbort: AbortController | null = null;
let viewerPollEtag: string | null = null;
let viewerPollBindingKey = "";
let viewerPollFailureKey = "";

function shouldRun(): boolean {
  return refs > 0 || frameListeners.size > 0 || statusListeners.size > 0;
}

function emitStatus(message: Record<string, unknown>): void {
  for (const listener of statusListeners) listener(message);
}

function emitFrame(frame: ScreenFeedBinaryFrame): void {
  for (const listener of frameListeners) listener(frame);
}

function stopViewerPollingFallback(resetValidator = false): void {
  if (viewerPollTimer !== null) window.clearTimeout(viewerPollTimer);
  viewerPollTimer = null;
  viewerPollAbort?.abort();
  viewerPollAbort = null;
  if (resetValidator) {
    viewerPollEtag = null;
    viewerPollBindingKey = "";
    viewerPollFailureKey = "";
  }
}

function emitLegacyFrame(binding: ViewerBinding, payload: LegacyScreenFramePayload): boolean {
  const frame = legacyScreenFeedFrame(binding, payload);
  if (!frame) return false;
  emitFrame(frame);
  return true;
}

function emitLegacyFailure(payload: LegacyScreenFramePayload, binding: ViewerBinding): void {
  const failure = objectRecord(payload.captureFailure);
  if (!failure) return;
  const failureKey = JSON.stringify([bindingKey(binding), failure.stage, failure.reason, failure.occurredAt]);
  if (failureKey === viewerPollFailureKey) return;
  viewerPollFailureKey = failureKey;
  emitStatus({ type: "screen-feed:failure", tabId: binding.tabId, failure });
}

function scheduleViewerPollingFallback(delayMs = VIEWER_FALLBACK_POLL_MS): void {
  if (
    viewerPollTimer !== null ||
    !viewerBinding ||
    frameListeners.size === 0 ||
    (socket?.readyState === WebSocket.OPEN && ready)
  ) {
    return;
  }
  viewerPollTimer = window.setTimeout(() => {
    viewerPollTimer = null;
    void pollViewerFallback();
  }, delayMs);
}

async function pollViewerFallback(): Promise<void> {
  const binding = viewerBinding;
  if (!binding || frameListeners.size === 0 || (socket?.readyState === WebSocket.OPEN && ready)) return;
  const key = bindingKey(binding);
  if (viewerPollBindingKey !== key) {
    viewerPollBindingKey = key;
    viewerPollEtag = null;
    viewerPollFailureKey = "";
  }

  const controller = new AbortController();
  viewerPollAbort?.abort();
  viewerPollAbort = controller;
  try {
    const response = await fetchViewerFallback(binding, viewerPollEtag, controller.signal);
    if (response.status === 304) {
      scheduleViewerPollingFallback();
      return;
    }
    if (!response.ok) {
      emitStatus({
        type: "screen-feed:error",
        code: "http-fallback-rejected",
        status: response.status,
      });
      scheduleViewerPollingFallback(VIEWER_FALLBACK_ERROR_POLL_MS);
      return;
    }
    viewerPollEtag = response.headers.get("ETag") || null;
    const payload = (await response.json()) as LegacyScreenFramePayload | null;
    if (payload) {
      emitLegacyFailure(payload, binding);
      if (emitLegacyFrame(binding, payload)) {
        emitStatus({ type: "screen-feed:viewer-bound", userId: binding.userId, tabId: binding.tabId });
      }
    }
    scheduleViewerPollingFallback();
  } catch {
    if (controller.signal.aborted) return;
    emitStatus({ type: "screen-feed:error", code: "http-fallback-failed" });
    scheduleViewerPollingFallback(VIEWER_FALLBACK_ERROR_POLL_MS);
  } finally {
    if (viewerPollAbort === controller) viewerPollAbort = null;
  }
}

function updateViewerBinding(binding: ViewerBinding): void {
  const nextKey = bindingKey(binding);
  if (nextKey !== bindingKey(viewerBinding)) {
    stopViewerPollingFallback(true);
    viewerBinding = binding;
  } else {
    viewerBinding = binding;
  }
  if (!ready || socket?.readyState !== WebSocket.OPEN) scheduleViewerPollingFallback(0);
}

function scheduleReconnect(): void {
  if (!shouldRun() || reconnectTimer !== null) return;
  reconnectTimer = window.setTimeout(
    () => {
      reconnectTimer = null;
      connect();
    },
    1000 + Math.floor(Math.random() * 500)
  );
}

function connect(): void {
  if (socket || !shouldRun()) return;
  const next = new WebSocket(targetUrl());
  next.binaryType = "arraybuffer";
  socket = next;
  ready = false;

  next.onmessage = (event) => {
    if (socket !== next) return;
    if (typeof event.data === "string") {
      try {
        const value = JSON.parse(event.data) as unknown;
        if (!value || typeof value !== "object" || Array.isArray(value)) return;
        const message = value as Record<string, unknown>;
        if (message.type === "realtime:ready") {
          ready = true;
          stopViewerPollingFallback();
          emitStatus({ type: "screen-feed-transport-ready" });
          return;
        }
        if (typeof message.type === "string" && message.type.startsWith("screen-feed:")) emitStatus(message);
      } catch {
        // Ignore non-screen-feed traffic sharing /ws.
      }
      return;
    }

    const consume = (bytes: Uint8Array) => {
      const decoded = decodeRemoteSupportBinaryPacket(bytes);
      if (!decoded) return;
      emitFrame({ header: decoded.header, jpeg: decoded.payload });
    };
    if (event.data instanceof ArrayBuffer) consume(new Uint8Array(event.data));
    else if (event.data instanceof Blob)
      void event.data.arrayBuffer().then((buffer) => consume(new Uint8Array(buffer)));
  };

  next.onclose = () => {
    if (socket !== next) return;
    socket = null;
    ready = false;
    emitStatus({ type: "screen-feed-transport-disconnected" });
    scheduleViewerPollingFallback(0);
    scheduleReconnect();
  };
  next.onerror = () => next.close();
}

function retain(): () => void {
  refs += 1;
  connect();
  let active = true;
  return () => {
    if (!active) return;
    active = false;
    refs = Math.max(0, refs - 1);
    if (!shouldRun()) {
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
      stopViewerPollingFallback(true);
      const current = socket;
      socket = null;
      ready = false;
      viewerBinding = null;
      current?.close(1000, "Screen feed idle");
    }
  };
}

export function subscribeScreenFeedTransportStatus(listener: StatusListener): () => void {
  statusListeners.add(listener);
  const release = retain();
  return () => {
    statusListeners.delete(listener);
    release();
  };
}

export function subscribeScreenFeedBinaryFrames(listener: FrameListener): () => void {
  frameListeners.add(listener);
  const release = retain();
  if (viewerBinding && (!ready || socket?.readyState !== WebSocket.OPEN)) scheduleViewerPollingFallback(0);
  return () => {
    frameListeners.delete(listener);
    if (frameListeners.size === 0) stopViewerPollingFallback();
    release();
  };
}

/**
 * Called by the actual <img> onLoad path. One animation frame after decode/load
 * is a closer approximation of browser-visible paint than acknowledging the
 * frame when the WebSocket message is merely dispatched to React.
 */
export function reportScreenFeedFrameRendered(capturedAt: string, tabId: string): void {
  const binding = viewerBinding;
  if (!binding || binding.tabId !== tabId || !capturedAt) return;
  window.requestAnimationFrame(() => {
    if (
      !socket ||
      socket.readyState !== WebSocket.OPEN ||
      !ready ||
      viewerBinding?.userId !== binding.userId ||
      viewerBinding?.tabId !== binding.tabId
    ) {
      return;
    }
    socket.send(viewerRenderedMessage(binding, capturedAt));
  });
}

export function sendScreenFeedControlMessage(message: Record<string, unknown>): boolean {
  const binding = normalizedViewerBinding(message);
  if (binding) updateViewerBinding(binding);
  if (!socket || socket.readyState !== WebSocket.OPEN || !ready) return false;
  socket.send(JSON.stringify(message));
  return true;
}

async function trySendScreenFeedBinaryFrame(header: RemoteSupportFrameHeader, jpeg: Blob): Promise<boolean> {
  if (!socket || socket.readyState !== WebSocket.OPEN || !ready) return false;
  const bytes = new Uint8Array(await jpeg.arrayBuffer());
  const packetBuffer = encodeScreenFeedPacket(header, bytes);
  socket.send(packetBuffer);
  return true;
}

export async function sendScreenFeedBinaryFrame(header: RemoteSupportFrameHeader, jpeg: Blob): Promise<boolean> {
  try {
    if (await trySendScreenFeedBinaryFrame(header, jpeg)) return true;
  } catch {
    // A binary encode/send failure still gets one chance through the recovery path.
  }
  try {
    return await sendScreenFeedHttpFallback(header, jpeg);
  } catch {
    return false;
  }
}
