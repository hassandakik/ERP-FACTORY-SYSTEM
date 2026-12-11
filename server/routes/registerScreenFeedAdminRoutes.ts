// Extracted from ./screenFeedRoutes.ts
import type { Express } from "express";
import { requireAuth } from "../auth";
import { logger } from "../lib/logger";
import { screenFeedCursorStore, screenFeedFailureStore, watcherPollStore } from "../screenFeedStore";
import { stopAllRemoteControlSessions } from "../services/remote-control-session/remoteControlSessionService";
import { getRemoteSupportCommandAuditHealth } from "../services/remoteSupportCommandAuditQueue";
import { screenFeedLiveHub } from "../services/screenFeedLiveHub";

import {
  emergencyDisableRemoteSupport,
  getRemoteSupportRuntimeSnapshot,
  resetRemoteSupportMetrics,
  restoreRemoteSupportBootDefaults,
  updateRemoteSupportFlags,
} from "../services/remote-support-runtime/remoteSupportRuntime";
import { screenFeedValidators as validate } from "./screen-feed/screenFeedRoutesSchemas";
import { requireDeveloper, runtimeActor } from "./screenFeedRoutesHelpers";

export function registerScreenFeedAdminRoutes(app: Express) {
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
}
