// Extracted from ./remoteControlSessionRoutes.ts
import type { Express } from "express";
import { requireAuth, requireLogin } from "../../auth";
import { getSessionCompanyId } from "../../lib/requestContext";
import { getRemoteMouseAuthorization } from "../../services/remote-control-command/remoteControlCommandService";
import {
  getActiveRemoteControlSession,
  getRemoteControlSession,
  heartbeatRemoteControlController,
  listActiveRemoteControlSessionsForController,
  listRemoteControlTabs,
  registerRemoteControlTab,
  startRemoteControlSession,
  stopRemoteControlSession,
  subscribeRemoteControlTarget,
} from "../../services/remote-control-session/remoteControlSessionService";
import { getRemoteKeyboardAuthorization } from "../../services/remote-keyboard-command/remoteKeyboardCommandService";
import { isRemoteSupportEnabled } from "../../services/remote-support-runtime/remoteSupportRuntime";
import {
  STATUS_REFRESH_MS,
  viewPermission,
  sessionUserId,
  sessionUsername,
  sessionRole,
  requireController,
  serializeSession,
  serializeMouseAuthorization,
  serializeKeyboardAuthorization,
  openEventStream,
  writeEvent,
  handleSessionError,
  writeAuditOrUnavailable,
} from "./remoteControlSessionHelpers";
import { validateRequest } from "../../lib/validateRequest";
import * as input from "./remoteControlSessionRoutesSchemas";

export function registerRemoteControlSessionSetupRoutes(app: Express) {
  app.get("/api/screen-feed/control/tabs/:userId", requireAuth, viewPermission, (req, res) => {
    if (!requireController(req, res)) return;
    res.setHeader("Cache-Control", "no-store");
    res.json({ tabs: listRemoteControlTabs(req.params.userId) });
  });

  app.post(
    "/api/screen-feed/control/tab-heartbeat",
    requireLogin,
    validateRequest(input.tabHeartbeatInput),
    (req, res) => {
      try {
        const session = registerRemoteControlTab({
          userId: sessionUserId(req),
          username: sessionUsername(req),
          tabId: req.body?.tabId,
          companyId: getSessionCompanyId(req),
          route: req.body?.route,
        });
        res.setHeader("Cache-Control", "no-store");
        if (!session) {
          res.status(204).end();
          return;
        }
        res.json({ session: serializeSession(session) });
      } catch (error) {
        handleSessionError(error, res);
      }
    }
  );

  app.get("/api/screen-feed/control/status", requireLogin, (req, res) => {
    const userId = sessionUserId(req);
    const tabId = typeof req.query.tabId === "string" ? req.query.tabId : "";
    if (!tabId) return res.status(400).json({ message: "A browser tab identifier is required." });

    try {
      registerRemoteControlTab({
        userId,
        username: sessionUsername(req),
        tabId,
        companyId: getSessionCompanyId(req),
        route: typeof req.query.route === "string" ? req.query.route : "/",
      });
    } catch (error) {
      return handleSessionError(error, res);
    }

    openEventStream(res);
    let closed = false;
    const sendStatus = () => {
      writeEvent(res, "control", {
        enabled: isRemoteSupportEnabled("remoteControl"),
        session: serializeSession(getActiveRemoteControlSession(userId, tabId)),
      });
    };
    const unsubscribe = subscribeRemoteControlTarget(userId, sendStatus);
    const refreshId = setInterval(sendStatus, STATUS_REFRESH_MS);
    const cleanup = () => {
      if (closed) return;
      closed = true;
      clearInterval(refreshId);
      unsubscribe();
      if (!res.writableEnded) res.end();
    };
    req.once("close", cleanup);
    res.once("close", cleanup);
    sendStatus();
  });

  app.get("/api/screen-feed/control/sessions/controller-active", requireAuth, viewPermission, (req, res) => {
    if (!requireController(req, res)) return;
    const controllerUserId = sessionUserId(req);
    const sessions = listActiveRemoteControlSessionsForController(controllerUserId)
      .filter((session) => session.companyId === getSessionCompanyId(req))
      .map((session) => {
        const keyboardAuthorization = getRemoteKeyboardAuthorization(session.id, controllerUserId);
        const refreshedSession = getRemoteControlSession(session.id) ?? session;
        return {
          ...serializeSession(refreshedSession)!,
          mouseAuthorization: serializeMouseAuthorization(getRemoteMouseAuthorization(session.id, controllerUserId)),
          keyboardAuthorization: serializeKeyboardAuthorization(keyboardAuthorization),
        };
      });
    res.setHeader("Cache-Control", "no-store");
    res.json({ sessions });
  });

  app.get("/api/screen-feed/control/sessions/active/:userId", requireAuth, viewPermission, (req, res) => {
    if (!requireController(req, res)) return;
    const session = getActiveRemoteControlSession(req.params.userId);
    res.setHeader("Cache-Control", "no-store");
    res.json({
      session: session?.companyId === getSessionCompanyId(req) ? serializeSession(session) : null,
    });
  });

  app.post(
    "/api/screen-feed/control/sessions",
    requireAuth,
    viewPermission,
    validateRequest(input.startSessionInput),
    async (req, res) => {
      if (!requireController(req, res)) return;
      try {
        const durationMinutes = Number(req.body?.durationMinutes);
        const session = startRemoteControlSession({
          targetUserId: req.body?.targetUserId,
          targetUsername: req.body?.targetUsername,
          requestedTabId: req.body?.tabId,
          controllerUserId: sessionUserId(req),
          controllerUsername: sessionUsername(req),
          controllerRole: sessionRole(req),
          controllerCompanyId: getSessionCompanyId(req),
          durationMs: Number.isFinite(durationMinutes) ? durationMinutes * 60 * 1000 : undefined,
        });
        const audited = await writeAuditOrUnavailable(
          {
            event: "session_started",
            session,
            actorUserId: sessionUserId(req),
            actorUsername: sessionUsername(req),
            details: { capability: "view", status: "requested", route: session.targetRoute },
          },
          res
        );
        if (!audited) {
          stopRemoteControlSession(session.id, "audit-unavailable");
          return;
        }
        res.status(201).json({ session: serializeSession(session) });
      } catch (error) {
        handleSessionError(error, res);
      }
    }
  );

  app.post(
    "/api/screen-feed/control/sessions/:sessionId/heartbeat",
    requireAuth,
    viewPermission,
    validateRequest(input.sessionActionInput),
    (req, res) => {
      if (!requireController(req, res)) return;
      const session = heartbeatRemoteControlController(req.params.sessionId, sessionUserId(req));
      if (!session || session.companyId !== getSessionCompanyId(req)) {
        return res.status(404).json({ message: "The support session is no longer active." });
      }
      res.setHeader("Cache-Control", "no-store");
      res.json({ session: serializeSession(session) });
    }
  );
}
