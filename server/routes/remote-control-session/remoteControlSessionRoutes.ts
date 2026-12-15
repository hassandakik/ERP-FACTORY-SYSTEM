import type { Express } from "express";
import { requireAuth, requireLogin } from "../../auth";
import {
  publishRemoteMouseCommandResult,
  subscribeRemoteMouseResults,
} from "../../services/remote-control-command/remoteControlCommandService";
import {
  getRemoteControlSession,
  isRemoteControlControllerRole,
  stopRemoteControlSession,
} from "../../services/remote-control-session/remoteControlSessionService";
import { writeRemoteSupportAudit } from "../../services/remote-support-audit/remoteSupportAuditService";
import { enqueueRemoteSupportCommandAudit } from "../../services/remoteSupportCommandAuditQueue";
import {
  COMMAND_HEARTBEAT_MS,
  mousePermission,
  sessionUserId,
  sessionUsername,
  sessionRole,
  requireController,
  serializeSession,
  serializeMouseCommandResult,
  openEventStream,
  writeEvent,
  writeHeartbeat,
  handleSessionError,
} from "./remoteControlSessionHelpers";
import { validateRequest } from "../../lib/validateRequest";
import * as input from "./remoteControlSessionRoutesSchemas";
import { registerRemoteControlSessionSetupRoutes } from "./registerRemoteControlSessionSetupRoutes";
import { registerRemoteControlCommandRoutes } from "./registerRemoteControlCommandRoutes";

export function registerRemoteControlSessionRoutes(app: Express): void {
  registerRemoteControlSessionSetupRoutes(app);

  registerRemoteControlCommandRoutes(app);

  app.get("/api/screen-feed/control/sessions/:sessionId/results", requireAuth, mousePermission, (req, res) => {
    if (!requireController(req, res)) return;
    let unsubscribe = () => {
      // Placeholder until the subscription below is created.
    };
    try {
      unsubscribe = subscribeRemoteMouseResults({
        sessionId: req.params.sessionId,
        controllerUserId: sessionUserId(req),
        listener: (result) => writeEvent(res, "result", serializeMouseCommandResult(result)),
      });
    } catch (error) {
      return handleSessionError(error, res);
    }
    openEventStream(res);
    let closed = false;
    const heartbeatId = setInterval(() => writeHeartbeat(res), COMMAND_HEARTBEAT_MS);
    const cleanup = () => {
      if (closed) return;
      closed = true;
      clearInterval(heartbeatId);
      unsubscribe();
      if (!res.writableEnded) res.end();
    };
    req.once("close", cleanup);
    res.once("close", cleanup);
    writeEvent(res, "ready", { sessionId: req.params.sessionId });
  });

  app.post(
    "/api/screen-feed/control/sessions/:sessionId/commands/:commandId/result",
    requireLogin,
    validateRequest(input.mouseCommandResultInput),
    (req, res) => {
      try {
        const result = publishRemoteMouseCommandResult({
          sessionId: req.params.sessionId,
          commandId: req.params.commandId,
          targetUserId: sessionUserId(req),
          targetTabId: req.body?.tabId,
          status: req.body?.status,
          reason: req.body?.reason,
        });
        const session = getRemoteControlSession(req.params.sessionId);
        if (session) {
          // The acknowledgement path is the employee tab's inner loop: one call
          // per executed command. Awaiting an insert here made every command
          // round trip pay for a write twice, so the row is batched instead.
          enqueueRemoteSupportCommandAudit({
            event: result.status === "blocked" ? "command_blocked" : "mouse_result",
            session,
            actorUserId: sessionUserId(req),
            actorUsername: sessionUsername(req),
            details: {
              capability: "mouse",
              status: result.status,
              reason: result.reason,
              route: session.targetRoute,
            },
          });
        }
        res.setHeader("Cache-Control", "no-store");
        res.json({ result: serializeMouseCommandResult(result) });
      } catch (error) {
        handleSessionError(error, res);
      }
    }
  );

  app.post(
    "/api/screen-feed/control/sessions/:sessionId/stop",
    requireLogin,
    validateRequest(input.stopSessionInput),
    async (req, res) => {
      const session = getRemoteControlSession(req.params.sessionId);
      if (!session) return res.status(404).json({ message: "Support session not found." });
      const actorUserId = sessionUserId(req);
      const actorIsTarget = session.targetUserId === actorUserId;
      const actorIsController = session.controllerUserId === actorUserId;
      const actorIsAuthorizedController = isRemoteControlControllerRole(sessionRole(req));
      if (!actorIsTarget && !actorIsController && !actorIsAuthorizedController) {
        return res.status(403).json({ message: "Access denied." });
      }
      const reason =
        typeof req.body?.reason === "string" && req.body.reason.trim()
          ? req.body.reason.trim().slice(0, 160)
          : actorIsTarget
            ? "target-emergency-stop"
            : "controller-stopped";
      const stopped = stopRemoteControlSession(session.id, reason);
      if (stopped) {
        try {
          await writeRemoteSupportAudit({
            event: "session_stopped",
            session: stopped,
            actorUserId,
            actorUsername: sessionUsername(req),
            details: { capability: "view", stopReason: reason, route: stopped.targetRoute },
          });
        } catch {
          // Stopping remains fail-safe even when the audit database is unavailable.
        }
      }
      res.setHeader("Cache-Control", "no-store");
      res.json({ session: serializeSession(stopped) });
    }
  );
}
