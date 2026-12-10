// Extracted from ./remoteKeyboardControlRoutes.ts
import type { Express } from "express";
import { requireLogin } from "../../auth";
import { publishRemoteKeyboardCommandResult } from "../../services/remote-keyboard-command/remoteKeyboardCommandService";
import { getRemoteControlSession } from "../../services/remote-control-session/remoteControlSessionService";
import { enqueueRemoteSupportCommandAudit } from "../../services/remoteSupportCommandAuditQueue";
import { validateRequest } from "../../lib/validateRequest";
import {
  keyboardResultInput,
  sessionUserId,
  sessionUsername,
  serializeResult,
  handleError,
} from "./remoteKeyboardControlRoutesHelpers";

export function registerRemoteKeyboardCommandResultRoute(app: Express): void {
  app.post(
    "/api/screen-feed/control/sessions/:sessionId/keyboard-commands/:commandId/result",
    requireLogin,
    validateRequest(keyboardResultInput),
    (req, res) => {
      try {
        const result = publishRemoteKeyboardCommandResult({
          sessionId: req.params.sessionId,
          commandId: req.params.commandId,
          targetUserId: sessionUserId(req),
          targetTabId: req.body?.tabId,
          status: req.body?.status,
          reason: req.body?.reason,
        });
        const session = getRemoteControlSession(req.params.sessionId);
        if (session) {
          // One acknowledgement per keystroke: batched for the same reason the
          // mouse acknowledgement path is.
          enqueueRemoteSupportCommandAudit({
            event: result.status === "blocked" ? "command_blocked" : "keyboard_result",
            session,
            actorUserId: sessionUserId(req),
            actorUsername: sessionUsername(req),
            details: {
              capability: "keyboard",
              status: result.status,
              reason: result.reason,
              route: session.targetRoute,
            },
          });
        }
        res.setHeader("Cache-Control", "no-store");
        res.json({ result: serializeResult(result) });
      } catch (error) {
        handleError(error, res);
      }
    }
  );
}
