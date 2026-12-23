import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "wouter";
import { markRemoteSupportAuthLost } from "@/components/remote-support-auth-lifecycle";
import { apiRequest } from "@/lib/queryClient";

export interface RemoteControlSessionView {
  id: string;
  companyId: number;
  targetUserId: string;
  targetUsername: string;
  targetTabId: string;
  targetRoute: string;
  controllerUserId: string;
  controllerUsername: string;
  controllerRole: string;
  scope: "erp-browser-tab";
  status: "active" | "stopped" | "expired";
  startedAt: string;
  expiresAt: string;
  stoppedAt: string | null;
  stopReason: string | null;
  capabilities: {
    mouse: boolean;
    keyboard: boolean;
    browserTabOnly: true;
  };
}

const TAB_KEY = "remote-support-browser-tab-id";
const HEARTBEAT_MS = 12_000;
// With no support session the tab only has to stay listed for supporters, so it
// beats half as often. This must stay well below TAB_PRESENCE_TTL_MS on the
// server, and below TARGET_HEARTBEAT_TTL_MS so a session that starts between
// two beats is not taken for a lost tab.
const IDLE_HEARTBEAT_MS = 24_000;

function createTabId(): string {
  if (typeof crypto === "undefined") return "";
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  if (typeof crypto.getRandomValues !== "function") return "";
  // randomUUID needs a secure context; getRandomValues does not (plain-HTTP LAN installs).
  const suffix = Array.from(crypto.getRandomValues(new Uint8Array(5)), (byte) =>
    byte.toString(16).padStart(2, "0")
  ).join("");
  return `tab-${Date.now()}-${suffix}`;
}

export function getRemoteSupportTabId(): string {
  if (typeof window === "undefined") return "server-rendered-tab";
  try {
    const existing = window.sessionStorage.getItem(TAB_KEY);
    if (existing) return existing;
    const next = createTabId();
    if (!next) return "";
    window.sessionStorage.setItem(TAB_KEY, next);
    return next;
  } catch {
    try {
      return createTabId();
    } catch {
      // Leave support disabled when secure entropy is unavailable; ERP still renders.
      return "";
    }
  }
}

function normalizeSession(value: unknown): RemoteControlSessionView | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const session = value as Partial<RemoteControlSessionView>;
  if (
    !session.id ||
    session.status !== "active" ||
    !session.targetTabId ||
    !Number.isInteger(session.companyId) ||
    typeof session.targetRoute !== "string"
  ) {
    return null;
  }
  return session as RemoteControlSessionView;
}

function isUnauthorized(error: unknown): boolean {
  return (
    !!error && typeof error === "object" && "status" in error && Number((error as { status?: unknown }).status) === 401
  );
}

// The route travels in a ref so navigation does not restart the heartbeat
// interval or reopen the status event stream.
function useCurrentRouteRef() {
  const [currentLocation] = useLocation();
  const routeRef = useRef(currentLocation || window.location.pathname);
  routeRef.current = currentLocation || window.location.pathname;
  return { routeRef, currentLocation };
}

// A navigation sends one heartbeat so a supporter still sees the new page promptly.
function useAnnounceRouteChange(authAvailable: boolean, currentLocation: string, heartbeat: () => Promise<void>) {
  const announcedRoute = useRef(currentLocation);
  useEffect(() => {
    if (!authAvailable || announcedRoute.current === currentLocation) return;
    announcedRoute.current = currentLocation;
    void heartbeat();
  }, [authAvailable, currentLocation, heartbeat]);
}

// Every tick beats while a session is live. A hidden tab cannot be the one a
// supporter is watching, so otherwise it stops announcing itself (and refreshes
// on return), and a visible one keeps the slower idle pace.
function useHeartbeatPace(sessionLive: boolean) {
  const live = useRef(sessionLive);
  live.current = sessionLive;
  const lastSentAt = useRef(0);
  return useMemo(
    () => ({
      sent: () => {
        lastSentAt.current = Date.now();
      },
      isDue: () => {
        if (live.current) return true;
        // Timers may fire a little early; half a tick of slack keeps the pace.
        const idleFor = Date.now() - lastSentAt.current;
        return document.visibilityState !== "hidden" && idleFor >= IDLE_HEARTBEAT_MS - HEARTBEAT_MS / 2;
      },
    }),
    []
  );
}

export function useRemoteControlSession() {
  const tabId = useMemo(() => getRemoteSupportTabId(), []);
  const [session, setSession] = useState<RemoteControlSessionView | null>(null);
  const [stopping, setStopping] = useState(false);
  const [authAvailable, setAuthAvailable] = useState(Boolean(tabId));
  const pace = useHeartbeatPace(session !== null);

  const handleUnauthorized = useCallback(() => {
    setSession(null);
    setAuthAvailable(false);
    markRemoteSupportAuthLost();
  }, []);

  const { routeRef, currentLocation } = useCurrentRouteRef();
  const heartbeat = useCallback(async () => {
    if (!authAvailable) return;
    pace.sent();
    try {
      const response = await apiRequest("POST", "/api/screen-feed/control/tab-heartbeat", {
        tabId,
        route: routeRef.current,
      });
      if (response.status === 204) {
        setSession(null);
        return;
      }
      const payload = await response.json();
      setSession(normalizeSession(payload?.session));
    } catch (error) {
      if (isUnauthorized(error)) handleUnauthorized();
      // The event stream or next heartbeat will restore non-auth failures.
    }
  }, [authAvailable, handleUnauthorized, pace, routeRef, tabId]);

  useEffect(() => {
    if (!authAvailable) return;
    void heartbeat();
    const heartbeatId = window.setInterval(() => {
      if (pace.isDue()) void heartbeat();
    }, HEARTBEAT_MS);
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") void heartbeat();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.clearInterval(heartbeatId);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [authAvailable, heartbeat, pace]);

  useEffect(() => {
    if (!authAvailable) return;
    let eventSource: EventSource | null = null;
    try {
      const params = new URLSearchParams({ tabId, route: routeRef.current });
      eventSource = new EventSource(`/api/screen-feed/control/status?${params.toString()}`, {
        withCredentials: true,
      });
      eventSource.addEventListener("control", (event) => {
        try {
          const payload = JSON.parse((event as MessageEvent<string>).data);
          setSession(normalizeSession(payload?.session));
        } catch {
          // A later event or heartbeat replaces malformed state.
        }
      });
    } catch {
      eventSource = null;
    }
    return () => eventSource?.close();
  }, [authAvailable, routeRef, tabId]);

  useAnnounceRouteChange(authAvailable, currentLocation, heartbeat);

  const stop = useCallback(async () => {
    if (!session || stopping || !authAvailable) return;
    setStopping(true);
    try {
      await apiRequest("POST", `/api/screen-feed/control/sessions/${encodeURIComponent(session.id)}/stop`, {
        reason: "target-emergency-stop",
      });
      setSession(null);
    } catch (error) {
      if (isUnauthorized(error)) handleUnauthorized();
      else throw error;
    } finally {
      setStopping(false);
    }
  }, [authAvailable, handleUnauthorized, session, stopping]);

  return { session, stopping, stop, tabId };
}
