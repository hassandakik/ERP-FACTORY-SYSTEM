import { useEffect } from "react";
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { BUILD_INFO_CHECK_MESSAGE_TYPE, parseRealtimeInvalidationMessage } from "@shared/realtimeInvalidation";
import { parseRealtimeChatEvent, type RealtimeChatEvent } from "@shared/realtimeChat";
import { getRealtimeClientId } from "@/lib/realtimeClientIdentity";
import {
  OFFLINE_PROBE_DELAY_MS,
  RECONNECT_BASE_DELAY_MS,
  RECONNECT_JITTER_RATIO,
  RECONNECT_MAX_DELAY_MS,
  resetPendingInvalidation,
  setRealtimeConnectionStatus,
  subscribers,
} from "./queryMatchesPendingInvalidation";
import {
  chatEventSubscribers,
  debounceTimer,
  dispatchChatEvent,
  handleInvalidate,
  handleVisibilityChange,
  managerRunning,
  runCatchUpInvalidation,
  setDebounceTimer,
  setManagerRunning,
  setMissedWhileHidden,
} from "./use-ws-invalidationDispatch";
let sharedSocket: WebSocket | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let hadSuccessfulConnection = false;
let firstConnectionDelayed = false;
let reconnectAttempt = 0;

/** Spread over a few seconds so every tab of a deploy does not ask at once. */
export const BUILD_INFO_CHECK_MAX_JITTER_MS = 3_000;

export function requestBuildInfoCheck(randomValue = Math.random()): void {
  if (typeof window === "undefined") return;
  window.setTimeout(
    () => window.dispatchEvent(new Event("erp:check-build-info")),
    Math.floor(randomValue * BUILD_INFO_CHECK_MAX_JITTER_MS)
  );
}

function isBuildInfoCheckMessage(payload: unknown): boolean {
  return (
    typeof payload === "object" &&
    payload !== null &&
    (payload as { type?: unknown }).type === BUILD_INFO_CHECK_MESSAGE_TYPE
  );
}

export function isRealtimeReadyMessage(payload: unknown): boolean {
  return (
    typeof payload === "object" &&
    payload !== null &&
    !Array.isArray(payload) &&
    (payload as { type?: unknown }).type === "realtime:ready"
  );
}

function websocketTarget(): string {
  const capacitorWsUrl: string = (import.meta.env?.VITE_WS_URL as string) || "";
  if (capacitorWsUrl) return capacitorWsUrl;
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}/ws`;
}

function browserIsOnline(): boolean {
  return typeof navigator === "undefined" || navigator.onLine !== false;
}

export function computeWsReconnectDelayMs(attempt: number, randomValue = Math.random()): number {
  const normalizedAttempt = Math.max(0, Math.min(10, Math.floor(attempt)));
  const exponential = Math.min(RECONNECT_MAX_DELAY_MS, RECONNECT_BASE_DELAY_MS * 2 ** normalizedAttempt);
  const boundedRandom = Math.max(0, Math.min(1, randomValue));
  const jitterMultiplier = 1 + (boundedRandom * 2 - 1) * RECONNECT_JITTER_RATIO;
  return Math.max(1_000, Math.min(RECONNECT_MAX_DELAY_MS, Math.round(exponential * jitterMultiplier)));
}

function connectSharedSocket(allowOfflineProbe = false): void {
  if (!managerRunning || subscribers.size === 0 || sharedSocket) return;
  if (!browserIsOnline() && !allowOfflineProbe) {
    if (!hadSuccessfulConnection) firstConnectionDelayed = true;
    setRealtimeConnectionStatus("disconnected");
    scheduleReconnect();
    return;
  }
  reconnectTimer = null;

  setRealtimeConnectionStatus("connecting");
  const socket = new WebSocket(websocketTarget());
  sharedSocket = socket;

  socket.onopen = () => {
    if (sharedSocket !== socket || !managerRunning) return;
    try {
      socket.send(JSON.stringify({ type: "realtime:identify", clientId: getRealtimeClientId() }));
    } catch {
      // Identification is a bandwidth optimization only; realtime still works
      // normally if an older/mock transport cannot send this handshake.
    }
    const shouldCatchUp = hadSuccessfulConnection || firstConnectionDelayed;
    reconnectAttempt = 0;
    firstConnectionDelayed = false;
    if (shouldCatchUp) runCatchUpInvalidation();
    // A reconnect usually follows a server restart (a deploy): look for a new build now.
    if (hadSuccessfulConnection) requestBuildInfoCheck();
    hadSuccessfulConnection = true;
  };

  socket.onmessage = (event) => {
    if (sharedSocket !== socket || !managerRunning) return;
    try {
      const payload = JSON.parse(event.data as string) as unknown;
      if (isBuildInfoCheckMessage(payload)) {
        requestBuildInfoCheck();
        return;
      }
      if (isRealtimeReadyMessage(payload)) {
        setRealtimeConnectionStatus("ready");
        return;
      }
      const invalidation = parseRealtimeInvalidationMessage(payload);
      if (invalidation) handleInvalidate(invalidation);
      const chatEvent = parseRealtimeChatEvent(payload);
      if (chatEvent) dispatchChatEvent(chatEvent);
    } catch {
      // Malformed or absent payload — ignore rather than surface a parse error.
    }
  };

  socket.onclose = () => {
    // An old socket can close after the manager has already been stopped and
    // restarted. Only the currently registered socket may schedule a reconnect.
    if (sharedSocket !== socket) return;
    sharedSocket = null;
    setRealtimeConnectionStatus("disconnected");
    scheduleReconnect();
  };

  socket.onerror = () => {
    socket.close();
  };
}

function scheduleReconnect(): void {
  if (!managerRunning || subscribers.size === 0 || reconnectTimer) return;
  const online = browserIsOnline();
  const delayMs = online ? computeWsReconnectDelayMs(reconnectAttempt) : OFFLINE_PROBE_DELAY_MS;
  reconnectAttempt = online ? Math.min(reconnectAttempt + 1, 10) : 0;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connectSharedSocket(!browserIsOnline());
  }, delayMs);
}

function handleOnline(): void {
  if (!managerRunning || subscribers.size === 0 || sharedSocket) return;
  if (reconnectTimer) clearTimeout(reconnectTimer);
  reconnectTimer = null;
  reconnectAttempt = 0;
  connectSharedSocket();
}

function handleOffline(): void {
  if (!managerRunning) return;
  reconnectAttempt = 0;

  // navigator.onLine is only a hint. If the existing socket is healthy, keep it
  // open so a false/transient offline event cannot create a 30-second blackout.
  if (sharedSocket) {
    if (reconnectTimer) clearTimeout(reconnectTimer);
    reconnectTimer = null;
    return;
  }

  if (reconnectTimer) clearTimeout(reconnectTimer);
  reconnectTimer = null;
  if (!hadSuccessfulConnection) firstConnectionDelayed = true;
  setRealtimeConnectionStatus("disconnected");
  scheduleReconnect();
}

/**
 * The server captures company/user scope when a WebSocket connects. Company
 * switching no longer reloads the browser, so a successful session switch must
 * replace the existing socket immediately or it would keep listening to the old
 * company. Pending old-company invalidations are discarded and the replacement
 * connection performs one catch-up refresh.
 */
export function refreshRealtimeSessionScope(): void {
  if (!managerRunning || subscribers.size === 0) return;
  if (reconnectTimer) clearTimeout(reconnectTimer);
  if (debounceTimer) clearTimeout(debounceTimer);
  reconnectTimer = null;
  setDebounceTimer(null);
  reconnectAttempt = 0;
  firstConnectionDelayed = true;
  setMissedWhileHidden(false);
  resetPendingInvalidation();

  const socket = sharedSocket;
  sharedSocket = null;
  setRealtimeConnectionStatus("connecting");
  socket?.close(1000, "Session scope changed");
  connectSharedSocket();
}

function startManager(): void {
  if (managerRunning) return;
  setManagerRunning(true);
  hadSuccessfulConnection = false;
  firstConnectionDelayed = false;
  setMissedWhileHidden(false);
  reconnectAttempt = 0;
  resetPendingInvalidation();
  document.addEventListener("visibilitychange", handleVisibilityChange);
  window.addEventListener("online", handleOnline);
  window.addEventListener("offline", handleOffline);
  connectSharedSocket();
}

function stopManager(): void {
  if (!managerRunning && !sharedSocket && !reconnectTimer && !debounceTimer) return;
  setManagerRunning(false);
  document.removeEventListener("visibilitychange", handleVisibilityChange);
  window.removeEventListener("online", handleOnline);
  window.removeEventListener("offline", handleOffline);
  if (reconnectTimer) clearTimeout(reconnectTimer);
  if (debounceTimer) clearTimeout(debounceTimer);
  reconnectTimer = null;
  setDebounceTimer(null);
  reconnectAttempt = 0;
  hadSuccessfulConnection = false;
  firstConnectionDelayed = false;
  setMissedWhileHidden(false);
  resetPendingInvalidation();
  setRealtimeConnectionStatus("disconnected");

  const socket = sharedSocket;
  sharedSocket = null;
  socket?.close();
}

function subscribe(queryClient: QueryClient): () => void {
  const current = subscribers.get(queryClient) ?? 0;
  subscribers.set(queryClient, current + 1);
  if (!managerRunning) startManager();

  let subscribed = true;
  return () => {
    if (!subscribed) return;
    subscribed = false;
    const count = subscribers.get(queryClient) ?? 0;
    if (count <= 1) subscribers.delete(queryClient);
    else subscribers.set(queryClient, count - 1);
    if (subscribers.size === 0) stopManager();
  };
}

export function subscribeRealtimeChatEvents(handler: (event: RealtimeChatEvent) => void): () => void {
  chatEventSubscribers.add(handler);
  return () => chatEventSubscribers.delete(handler);
}

export function resetWsInvalidationManagerForTests(): void {
  subscribers.clear();
  chatEventSubscribers.clear();
  stopManager();
}

export function useWsInvalidation() {
  const queryClient = useQueryClient();
  useEffect(() => subscribe(queryClient), [queryClient]);
}
