// Extracted from ./screenFeedRoutes.ts
import type { Express, Request, Response } from "express";
import { requireAuth, requireLogin } from "../auth";
import { logger } from "../lib/logger";
import { requireActionAccess } from "../lib/permissionMiddleware";
import { getSessionRole, getSessionUserId } from "../lib/requestContext";
import {
  normalizeScreenFeedTabId,
  screenFeedCursorStore,
  screenFeedFailureStore,
  screenFeedStoreKey,
  watcherPollStore,
} from "../screenFeedStore";
import { isRemoteControlControllerRole, stopAllRemoteControlSessions } from "../services/remoteControlSessionService";
import { getRemoteSupportCommandAuditHealth } from "../services/remoteSupportCommandAuditQueue";
import { screenFeedLiveHub } from "../services/screenFeedLiveHub";
import {
  emergencyDisableRemoteSupport,
  getRemoteSupportRuntimeSnapshot,
  isRemoteSupportEnabled,
  recordRemoteSupportMetric,
  resetRemoteSupportMetrics,
  restoreRemoteSupportBootDefaults,
  updateRemoteSupportFlags,
} from "../services/remoteSupportRuntime";
import { screenFeedValidators as validate } from "./screenFeedRoutesSchemas";

export const WATCHER_TIMEOUT_MS = 12000;

const LIVE_STATUS_REFRESH_MS = 4000;

export const viewPermission = requireActionAccess("remote_support_view");

export type FlushableResponse = Response & { flush?: () => void };

function requireDeveloper(req: Request, res: Response): boolean {
  if (getSessionRole(req) !== "Developer") {
    res.status(403).json({ message: "Access denied." });
    return false;
  }
  return true;
}

export function requireSupportController(req: Request, res: Response): boolean {
  if (!isRemoteControlControllerRole(getSessionRole(req))) {
    res.status(403).json({ message: "Access denied." });
    return false;
  }
  return true;
}

function runtimeActor(req: Request): string {
  return String(getSessionUserId(req));
}

export function requestTabId(req: Request): string {
  return normalizeScreenFeedTabId(req.query.tabId ?? req.body?.tabId);
}

export function openEventStream(res: Response): void {
  res.status(200);
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders();
  res.write("retry: 3000\n\n");
}

export function writeEvent(res: Response, event: string, payload: unknown): void {
  if (res.writableEnded || res.destroyed) return;
  res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
  (res as FlushableResponse).flush?.();
}

export function isFeedBeingWatched(userId: string, tabId: string): boolean {
  const key = screenFeedStoreKey(userId, tabId);
  if (screenFeedLiveHub.hasViewer(key)) return true;
  const lastPoll = watcherPollStore.get(key) ?? 0;
  return lastPoll > 0 && Date.now() - lastPoll < WATCHER_TIMEOUT_MS;
}

export function registerScreenFeedRoutesStep1(app: Express) {
  app.get("/api/screen-feed/admin/runtime", requireAuth, (req, res) => {
    if (!requireDeveloper(req, res)) return;
    res.setHeader("Cache-Control", "no-store");
    res.json({ ...getRemoteSupportRuntimeSnapshot(), commandAuditQueue: getRemoteSupportCommandAuditHealth() });
  });

  app.get("/api/screen-feed/admin/audit-queue-health", requireAuth, (req, res) => {
    if (!requireDeveloper(req, res)) return;
    res.setHeader("Cache-Control", "no-store");
    res.json(getRemoteSupportCommandAuditHealth());
  });

  app.patch("/api/screen-feed/admin/runtime", requireAuth, validate.runtimePatch, (req, res) => {
    if (!requireDeveloper(req, res)) return;
    const patch = req.body?.flags ?? req.body ?? {};
    const snapshot = updateRemoteSupportFlags(patch, runtimeActor(req));
    if (!snapshot.flags.screenFeedEnabled) {
      watcherPollStore.clear();
      screenFeedCursorStore.clear();
      screenFeedFailureStore.clear();
    }
    if (!snapshot.flags.screenFeedEnabled || !snapshot.flags.fastScreenFeed) screenFeedLiveHub.disconnectAll();
    if (!snapshot.flags.remoteControl) stopAllRemoteControlSessions("runtime-disabled");
    res.setHeader("Cache-Control", "no-store");
    res.json(snapshot);
  });

  app.post("/api/screen-feed/admin/runtime/emergency-stop", requireAuth, validate.adminAction, (req, res) => {
    if (!requireDeveloper(req, res)) return;
    watcherPollStore.clear();
    screenFeedCursorStore.clear();
    screenFeedFailureStore.clear();
    screenFeedLiveHub.disconnectAll();
    stopAllRemoteControlSessions("global-emergency-stop");
    const snapshot = emergencyDisableRemoteSupport(runtimeActor(req));
    logger.warn(`[RemoteSupport] emergency stop activated by ${runtimeActor(req)}`);
    res.setHeader("Cache-Control", "no-store");
    res.json(snapshot);
  });

  app.post("/api/screen-feed/admin/runtime/restore-defaults", requireAuth, validate.adminAction, (req, res) => {
    if (!requireDeveloper(req, res)) return;
    stopAllRemoteControlSessions("runtime-defaults-restored");
    const snapshot = restoreRemoteSupportBootDefaults(runtimeActor(req));
    res.setHeader("Cache-Control", "no-store");
    res.json(snapshot);
  });

  app.post("/api/screen-feed/admin/runtime/reset-metrics", requireAuth, validate.adminAction, (req, res) => {
    if (!requireDeveloper(req, res)) return;
    res.setHeader("Cache-Control", "no-store");
    res.json(resetRemoteSupportMetrics());
  });

  app.get("/api/screen-feed/capabilities", requireAuth, viewPermission, (req, res) => {
    if (!requireSupportController(req, res)) return;
    res.setHeader("Cache-Control", "no-store");
    const screenFeedEnabled = isRemoteSupportEnabled("screenFeedEnabled");
    res.json({
      flags: {
        screenFeedEnabled,
        fastScreenFeed: screenFeedEnabled && isRemoteSupportEnabled("fastScreenFeed"),
        remoteControl: screenFeedEnabled && isRemoteSupportEnabled("remoteControl"),
        keyboardControl: screenFeedEnabled && isRemoteSupportEnabled("keyboardControl"),
      },
    });
  });

  // Legacy SSE recovery only. Normal status delivery is tab-scoped WebSocket.
  app.get("/api/screen-feed/live/status", requireLogin, (req, res) => {
    if (!isRemoteSupportEnabled("screenFeedEnabled") || !isRemoteSupportEnabled("fastScreenFeed")) {
      res.setHeader("Cache-Control", "no-store");
      return res.status(204).end();
    }
    const userId = String(getSessionUserId(req));
    const tabId = requestTabId(req);
    const key = screenFeedStoreKey(userId, tabId);
    const wantsEventStream = String(req.headers.accept ?? "")
      .toLowerCase()
      .includes("text/event-stream");
    if (!wantsEventStream) {
      res.setHeader("Cache-Control", "no-store");
      return res.json({ watched: isFeedBeingWatched(userId, tabId), fast: true, tabId });
    }
    openEventStream(res);
    recordRemoteSupportMetric("liveStatusConnected");
    const sendStatus = () =>
      writeEvent(res, "status", { watched: isFeedBeingWatched(userId, tabId), fast: true, tabId });
    const unsubscribeStatus = screenFeedLiveHub.subscribeStatus(key, sendStatus);
    let unsubscribeDisconnect = () => {};
    let closed = false;
    const refreshId = setInterval(sendStatus, LIVE_STATUS_REFRESH_MS);
    const cleanup = () => {
      if (closed) return;
      closed = true;
      clearInterval(refreshId);
      unsubscribeStatus();
      unsubscribeDisconnect();
      if (!res.writableEnded) res.end();
    };
    unsubscribeDisconnect = screenFeedLiveHub.subscribeDisconnect(cleanup);
    req.once("close", cleanup);
    res.once("close", cleanup);
    sendStatus();
  });
}
