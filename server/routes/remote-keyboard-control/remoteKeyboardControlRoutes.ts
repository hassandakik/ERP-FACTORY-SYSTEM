import type { Express, Response } from "express";
import { requireAuth, requireLogin } from "../../auth";
import { getSessionCompanyId } from "../../lib/requestContext";
import {
  assertRemoteKeyboardCommandAdmission,
  authorizeRemoteKeyboardControl,
  publishRemoteKeyboardCommand,
  revokeRemoteKeyboardControl,
  subscribeRemoteKeyboardCommands,
  subscribeRemoteKeyboardResults,
} from "../../services/remote-keyboard-command/remoteKeyboardCommandService";
import { getRemoteControlSession } from "../../services/remote-control-session/remoteControlSessionService";
import {
  remoteSupportCommandAuditDetails,
  writeRemoteSupportAudit,
} from "../../services/remote-support-audit/remoteSupportAuditService";
import {
  enqueueRemoteSupportCommandAudit,
  isRemoteSupportCommandAuditAccepting,
} from "../../services/remoteSupportCommandAuditQueue";
import { isRemoteKeyboardAllowedOnRoute } from "../../services/remoteSupportSensitiveActionPolicy";
import { validateRequest } from "../../lib/validateRequest";
import {
  authorizationInput,
  keyboardCommandInput,
  keyboardPermission,
  sessionUserId,
  sessionUsername,
  passwordConfirmedAt,
  requireController,
  serializeAuthorization,
  serializeCommand,
  serializeResult,
  handleError,
  respondAuditUnavailable,
  auditOrBlock,
} from "./remoteKeyboardControlRoutesHelpers";
import { registerRemoteKeyboardCommandResultRoute } from "./remoteKeyboardCommandResultRoute";

const STREAM_HEARTBEAT_MS = 5000;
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

export function registerRemoteKeyboardControlRoutes(app: Express): void {
  app.post(
    "/api/screen-feed/control/sessions/:sessionId/keyboard-authorization",
    requireAuth,
    keyboardPermission,
    validateRequest(authorizationInput),
    async (req, res) => {
      if (!requireController(req, res)) return;
      try {
        const authorization = authorizeRemoteKeyboardControl({
          sessionId: req.params.sessionId,
          controllerUserId: sessionUserId(req),
          passwordConfirmedAt: passwordConfirmedAt(req),
        });
        const session = getRemoteControlSession(req.params.sessionId);
        if (!session || session.companyId !== getSessionCompanyId(req)) {
          revokeRemoteKeyboardControl({ sessionId: req.params.sessionId, controllerUserId: sessionUserId(req) });
          return res.status(404).json({ message: "Support session not found." });
        }
        const audited = await auditOrBlock(
          {
            event: "keyboard_authorized",
            session,
            actorUserId: sessionUserId(req),
            actorUsername: sessionUsername(req),
            details: { capability: "keyboard", status: "requested", route: session.targetRoute },
          },
          res
        );
        if (!audited) {
          revokeRemoteKeyboardControl({ sessionId: session.id, controllerUserId: sessionUserId(req) });
          return;
        }
        res.setHeader("Cache-Control", "no-store");
        res.json({ authorization: serializeAuthorization(authorization) });
      } catch (error) {
        handleError(error, res);
      }
    }
  );

  registerKeyboardAuthorizationRevocation(app);

  app.get("/api/screen-feed/control/keyboard-commands", requireLogin, (req, res) => {
    const sessionId = typeof req.query.sessionId === "string" ? req.query.sessionId : "";
    const tabId = typeof req.query.tabId === "string" ? req.query.tabId : "";
    if (!sessionId || !tabId) {
      return res.status(400).json({ message: "A support session and browser tab are required." });
    }
    let unsubscribe = () => {
      // Placeholder until the subscription below is created.
    };
    try {
      unsubscribe = subscribeRemoteKeyboardCommands({
        sessionId,
        targetUserId: sessionUserId(req),
        targetTabId: tabId,
        listener: (command) => writeEvent(res, "command", serializeCommand(command)),
      });
    } catch (error) {
      return handleError(error, res);
    }
    openEventStream(res);
    let closed = false;
    const heartbeatId = setInterval(() => writeHeartbeat(res), STREAM_HEARTBEAT_MS);
    const cleanup = () => {
      if (closed) return;
      closed = true;
      clearInterval(heartbeatId);
      unsubscribe();
      if (!res.writableEnded) res.end();
    };
    req.once("close", cleanup);
    res.once("close", cleanup);
    writeEvent(res, "ready", { sessionId, tabId });
  });

  app.post(
    "/api/screen-feed/control/sessions/:sessionId/keyboard-commands",
    requireAuth,
    keyboardPermission,
    validateRequest(keyboardCommandInput),
    async (req, res) => {
      if (!requireController(req, res)) return;
      try {
        const session = getRemoteControlSession(req.params.sessionId);
        if (!session || session.companyId !== getSessionCompanyId(req)) {
          return res.status(404).json({ message: "Support session not found." });
        }
        if (!isRemoteKeyboardAllowedOnRoute(session.targetRoute)) {
          await writeRemoteSupportAudit({
            event: "command_blocked",
            session,
            actorUserId: sessionUserId(req),
            actorUsername: sessionUsername(req),
            details: {
              capability: "keyboard",
              commandType: typeof req.body?.type === "string" ? req.body.type : "invalid",
              status: "denied",
              reason: "sensitive-route",
              route: session.targetRoute,
            },
          });
          return res.status(403).json({
            code: "SENSITIVE_REMOTE_ACTION_BLOCKED",
            message: "Keyboard control is blocked on this sensitive ERP route.",
          });
        }
        // Phase 10: admission first. Rate, authorization, and target-channel
        // refusals used to happen inside publication, after an audit row had
        // already been written for a keystroke that was then discarded.
        assertRemoteKeyboardCommandAdmission({
          sessionId: session.id,
          controllerUserId: sessionUserId(req),
        });

        if (!isRemoteSupportCommandAuditAccepting()) return respondAuditUnavailable(res);
        const accepted = enqueueRemoteSupportCommandAudit({
          event: "keyboard_command",
          session,
          actorUserId: sessionUserId(req),
          actorUsername: sessionUsername(req),
          details: remoteSupportCommandAuditDetails({
            capability: "keyboard",
            commandType: typeof req.body?.type === "string" ? req.body.type : "invalid",
            key: typeof req.body?.key === "string" ? req.body.key : undefined,
            text: typeof req.body?.text === "string" ? req.body.text : undefined,
            route: session.targetRoute,
          }),
        });
        if (!accepted) return respondAuditUnavailable(res);

        const command = publishRemoteKeyboardCommand({
          sessionId: session.id,
          controllerUserId: sessionUserId(req),
          type: req.body?.type,
          text: req.body?.text,
          key: req.body?.key,
          shiftKey: req.body?.shiftKey,
          admitted: true,
        });
        res.status(202).json({ command: serializeCommand(command) });
      } catch (error) {
        handleError(error, res);
      }
    }
  );

  app.get(
    "/api/screen-feed/control/sessions/:sessionId/keyboard-results",
    requireAuth,
    keyboardPermission,
    (req, res) => {
      if (!requireController(req, res)) return;
      let unsubscribe = () => {
        // Placeholder until the subscription below is created.
      };
      try {
        unsubscribe = subscribeRemoteKeyboardResults({
          sessionId: req.params.sessionId,
          controllerUserId: sessionUserId(req),
          listener: (result) => writeEvent(res, "result", serializeResult(result)),
        });
      } catch (error) {
        return handleError(error, res);
      }
      openEventStream(res);
      let closed = false;
      const heartbeatId = setInterval(() => writeHeartbeat(res), STREAM_HEARTBEAT_MS);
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
    }
  );

  registerRemoteKeyboardCommandResultRoute(app);
}

function registerKeyboardAuthorizationRevocation(app: Express) {
  app.post(
    "/api/screen-feed/control/sessions/:sessionId/keyboard-authorization/revoke",
    requireAuth,
    keyboardPermission,
    validateRequest(authorizationInput),
    async (req, res) => {
      if (!requireController(req, res)) return;
      try {
        const session = getRemoteControlSession(req.params.sessionId);
        if (!session || session.companyId !== getSessionCompanyId(req)) {
          return res.status(404).json({ message: "Support session not found." });
        }
        revokeRemoteKeyboardControl({ sessionId: session.id, controllerUserId: sessionUserId(req) });
        await writeRemoteSupportAudit({
          event: "keyboard_revoked",
          session: getRemoteControlSession(session.id) ?? session,
          actorUserId: sessionUserId(req),
          actorUsername: sessionUsername(req),
          details: { capability: "keyboard", status: "requested", route: session.targetRoute },
        });
        res.setHeader("Cache-Control", "no-store");
        res.json({ authorization: null });
      } catch (error) {
        handleError(error, res);
      }
    }
  );
}
