import type { Express, Response } from "express";
import { requireAuth, requireLogin } from "../auth";
import { getSessionUserId } from "../lib/requestContext";
import {
  screenFeedCursorStore,
  screenFeedFailureStore,
  screenFeedStore,
  screenFeedStoreKey,
  watcherPollStore,
} from "../screenFeedStore";
import { screenFeedLiveHub } from "../services/screenFeedLiveHub";

import { beginScreenWatch, endScreenWatch } from "../services/screenWatchAuditService";
import {
  isRemoteSupportEnabled,
  recordRemoteSupportMetric,
} from "../services/remote-support-runtime/remoteSupportRuntime";
import {
  LIVE_STATUS_REFRESH_MS,
  LIVE_HEARTBEAT_MS,
  viewPermission,
  requireSupportController,
  requestTabId,
  authorizeFrameAccess,
  isFeedBeingWatched,
  serializeCursor,
  serializeFailure,
  serializeFrame,
} from "./screenFeedRoutesHelpers";
import { registerScreenFeedAdminRoutes } from "./registerScreenFeedAdminRoutes";
import { registerScreenFeedFrameRoutes } from "./registerScreenFeedFrameRoutes";

type FlushableResponse = Response & { flush?: () => void };

function openEventStream(res: Response): void {
  res.status(200);
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders();
  res.write("retry: 3000\n\n");
}

function writeEvent(res: Response, event: string, payload: unknown): void {
  if (res.writableEnded || res.destroyed) return;
  res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
  (res as FlushableResponse).flush?.();
}

function writeHeartbeat(res: Response): void {
  if (res.writableEnded || res.destroyed) return;
  res.write(`: heartbeat ${Date.now()}\n\n`);
  (res as FlushableResponse).flush?.();
}

export function registerScreenFeedRoutes(app: Express) {
  registerScreenFeedAdminRoutes(app);

  registerGetScreenfeedCapabilities(app);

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
    let unsubscribeDisconnect = () => {
      // Placeholder until the disconnect listener below is registered.
    };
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

  app.get("/api/screen-feed/live/:userId", requireAuth, viewPermission, async (req, res) => {
    if (!requireSupportController(req, res)) return;
    if (!isRemoteSupportEnabled("screenFeedEnabled") || !isRemoteSupportEnabled("fastScreenFeed")) {
      res.setHeader("Cache-Control", "no-store");
      return res.status(204).end();
    }

    const watchedUserId = req.params.userId;
    const tabId = requestTabId(req);
    const key = screenFeedStoreKey(watchedUserId, tabId);
    const access = await authorizeFrameAccess(req, res, watchedUserId);
    if (!access) return;

    openEventStream(res);
    recordRemoteSupportMetric("liveViewerConnected");
    watcherPollStore.set(key, Date.now());

    const frame = screenFeedStore.get(key);
    void beginScreenWatch({
      companyId: access.companyId,
      controllerUserId: access.actor.userId,
      controllerUsername: access.actor.username,
      controllerRole: access.actor.role,
      targetUserId: watchedUserId,
      targetUsername: frame?.username,
    });

    const unsubscribeFrames = screenFeedLiveHub.subscribeFrames(key, (nextFrame) => {
      writeEvent(res, "frame", serializeFrame(nextFrame, screenFeedFailureStore.get(key)));
    });
    const unsubscribeCursors = screenFeedLiveHub.subscribeCursors(key, (cursor) =>
      writeEvent(res, "cursor", serializeCursor(cursor))
    );
    const unsubscribeFailures = screenFeedLiveHub.subscribeFailures(key, (failure) =>
      writeEvent(res, "capture-failure", serializeFailure(failure))
    );
    let unsubscribeDisconnect = () => {
      // Placeholder until the disconnect listener below is registered.
    };
    let closed = false;

    const heartbeatId = setInterval(() => {
      watcherPollStore.set(key, Date.now());
      void beginScreenWatch({
        companyId: access.companyId,
        controllerUserId: access.actor.userId,
        controllerUsername: access.actor.username,
        controllerRole: access.actor.role,
        targetUserId: watchedUserId,
        targetUsername: screenFeedStore.get(key)?.username,
      });
      writeHeartbeat(res);
    }, LIVE_HEARTBEAT_MS);

    const cleanup = () => {
      if (closed) return;
      closed = true;
      clearInterval(heartbeatId);
      unsubscribeFrames();
      unsubscribeCursors();
      unsubscribeFailures();
      unsubscribeDisconnect();
      void endScreenWatch({
        controllerUserId: access.actor.userId,
        targetUserId: watchedUserId,
        stopReason: "live-viewer-closed",
      });
      if (!screenFeedLiveHub.hasViewer(key)) {
        watcherPollStore.delete(key);
        screenFeedLiveHub.notifyStatus(key);
      }
      if (!res.writableEnded) res.end();
    };

    unsubscribeDisconnect = screenFeedLiveHub.subscribeDisconnect(cleanup);
    req.once("close", cleanup);
    res.once("close", cleanup);
    writeEvent(res, "ready", { userId: watchedUserId, tabId });
    const currentFrame = screenFeedStore.get(key);
    const currentFailure = screenFeedFailureStore.get(key);
    if (currentFrame) writeEvent(res, "frame", serializeFrame(currentFrame, currentFailure));
    if (currentFailure) writeEvent(res, "capture-failure", serializeFailure(currentFailure));
    const currentCursor = screenFeedCursorStore.get(key);
    if (currentCursor) writeEvent(res, "cursor", serializeCursor(currentCursor));
  });

  registerScreenFeedFrameRoutes(app);
}

function registerGetScreenfeedCapabilities(app: Express) {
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
}
