// Extracted from ./screenFeedRoutes.ts
import type { Express, Request, Response } from "express";
import { requireAuth, requireLogin } from "../auth";
import { logger } from "../lib/logger";
import { getSessionRole, getSessionUserId, getSessionUsername } from "../lib/requestContext";
import {
  screenFeedCursorStore,
  screenFeedFailureStore,
  screenFeedStore,
  screenFeedStoreKey,
  watcherPollStore,
  type ScreenFeedCursor,
  type ScreenFeedFailureInfo,
  type ScreenFrame,
} from "../screenFeedStore";
import { screenFeedLiveHub } from "../services/screenFeedLiveHub";
import { assertScreenFeedTenantAccess } from "../services/screenFeedTenantGate";
import { beginScreenWatch, endScreenWatch } from "../services/screenWatchAuditService";
import { isRemoteSupportEnabled, recordRemoteSupportMetric } from "../services/remoteSupportRuntime";
import {
  viewPermission,
  requireSupportController,
  requestTabId,
  openEventStream,
  writeEvent,
  isFeedBeingWatched,
  type FlushableResponse,
} from "./registerScreenFeedRoutesStep1";

const LIVE_HEARTBEAT_MS = 5000;

export const isDev = process.env.NODE_ENV !== "production";

function sessionCompanyId(req: Request): number | null {
  const value = (req.session as { currentCompanyId?: unknown } | undefined)?.currentCompanyId;
  const companyId = Number(value);
  return Number.isInteger(companyId) && companyId > 0 ? companyId : null;
}

function sessionActor(req: Request) {
  return {
    userId: String(getSessionUserId(req)),
    username: getSessionUsername(req) || String(getSessionUserId(req)),
    role: getSessionRole(req) || "",
    companyId: sessionCompanyId(req),
  };
}

export async function authorizeFrameAccess(req: Request, res: Response, watchedUserId: string) {
  const actor = sessionActor(req);
  const gate = await assertScreenFeedTenantAccess({
    controllerRole: actor.role,
    controllerCompanyId: actor.companyId,
    watchedUserId,
  });
  if (!gate.allowed) {
    res.status(gate.status).json({ message: gate.message });
    return null;
  }
  return { actor, companyId: gate.companyId };
}

function writeHeartbeat(res: Response): void {
  if (res.writableEnded || res.destroyed) return;
  res.write(`: heartbeat ${Date.now()}\n\n`);
  (res as FlushableResponse).flush?.();
}

function serializeCursor(cursor: ScreenFeedCursor | null | undefined) {
  if (!cursor) return null;
  return { x: cursor.x, y: cursor.y, ts: cursor.ts, visible: cursor.visible };
}

export function serializeFailure(failure: ScreenFeedFailureInfo | null | undefined) {
  if (!failure) return null;
  return {
    stage: failure.stage,
    reason: failure.reason,
    occurredAt: failure.occurredAt.toISOString(),
    durationMs: failure.durationMs ?? null,
  };
}

export function serializeFrame(frame: ScreenFrame, failure?: ScreenFeedFailureInfo | null) {
  return {
    dataUrl: frame.dataUrl,
    capturedAt: frame.capturedAt.toISOString(),
    receivedAt: frame.capturedAt.toISOString(),
    clientCapturedAt: frame.clientCapturedAt?.toISOString() ?? null,
    username: frame.username,
    tabId: frame.tabId,
    clicks: frame.clicks,
    cursor: serializeCursor(frame.cursor),
    viewport: frame.viewport ?? null,
    capture: frame.capture ?? null,
    captureFailure: serializeFailure(failure),
  };
}

export function registerScreenFeedRoutesStep2(app: Express) {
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
    let unsubscribeDisconnect = () => {};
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

  app.get("/api/screen-feed/being-watched", requireLogin, (req, res) => {
    recordRemoteSupportMetric("watcherStatusPoll");
    if (!isRemoteSupportEnabled("screenFeedEnabled")) return res.json({ watched: false, fast: false });
    const userId = String(getSessionUserId(req));
    const tabId = requestTabId(req);
    const key = screenFeedStoreKey(userId, tabId);
    const lastPoll = watcherPollStore.get(key) ?? 0;
    const ageMs = Date.now() - lastPoll;
    const watched = isFeedBeingWatched(userId, tabId);
    if (isDev) {
      logger.info(
        `[ScreenFeed] being-watched userId=${userId} tabId=${tabId} watched=${watched} lastPollAgeMs=${lastPoll > 0 ? ageMs : "never"}`
      );
    }
    res.json({
      watched,
      fast: isRemoteSupportEnabled("fastScreenFeed"),
      tabId,
      ...(isDev ? { userId, lastWatcherPollAgeMs: lastPoll > 0 ? ageMs : null } : {}),
    });
  });
}
