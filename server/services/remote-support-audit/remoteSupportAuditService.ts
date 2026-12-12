import { auditLog } from "@shared/schema";
import { db } from "../../db";
import { logger } from "../../lib/logger";
import { installRemoteSupportAuditRetention } from "./remoteSupportAuditRetention";
import { subscribeRemoteControlSessionStops } from "../remote-control-session/remoteControlSessionService";
import {
  boundedText,
  buildRemoteSupportAuditRow,
  type RemoteSupportAuditDetails,
  type RemoteSupportAuditInput,
} from "../shared/remoteSupportAuditRow";

const auditedStoppedSessionIds = new Set<string>();
let stopAuditInstalled = false;

export {
  buildRemoteSupportAuditChanges,
  buildRemoteSupportAuditRow,
  type RemoteSupportAuditDetails,
  type RemoteSupportAuditEvent,
  type RemoteSupportAuditInput,
} from "../shared/remoteSupportAuditRow";

export async function writeRemoteSupportAudit(input: RemoteSupportAuditInput): Promise<void> {
  if (input.event === "session_stopped" && auditedStoppedSessionIds.has(input.session.id)) return;

  try {
    await db.insert(auditLog).values(buildRemoteSupportAuditRow(input));
    if (input.event === "session_stopped") auditedStoppedSessionIds.add(input.session.id);
  } catch (error) {
    logger.error("[RemoteSupport] permanent audit write failed", {
      error,
      event: input.event,
      sessionId: input.session.id,
      companyId: input.session.companyId,
    });
    throw error;
  }
}

export function installRemoteSupportSessionStopAudit(): void {
  installRemoteSupportAuditRetention();
  if (stopAuditInstalled) return;
  stopAuditInstalled = true;
  subscribeRemoteControlSessionStops((session) => {
    // A stopped session is the natural boundary for the batched per-command
    // queue: the history of what was just done should be readable immediately
    // rather than after the next interval tick. Imported lazily so the queue
    // and its interval timer load only once a session has actually stopped.
    void import("../remoteSupportCommandAuditQueue")
      .then((queue) => queue.flushRemoteSupportCommandAudits())
      .catch(() => undefined);
    void writeRemoteSupportAudit({
      event: "session_stopped",
      session,
      actorUserId: session.controllerUserId,
      actorUsername: session.controllerUsername,
      details: {
        capability: "view",
        stopReason: session.stopReason,
        route: session.targetRoute,
      },
    }).catch(() => undefined);
  });
}

export function remoteSupportCommandAuditDetails(input: {
  capability: "mouse" | "keyboard";
  commandType: string;
  sequence?: number;
  key?: string;
  text?: string;
  route?: string;
}): RemoteSupportAuditDetails {
  return {
    capability: input.capability,
    commandType: boundedText(input.commandType, 80) ?? "unknown",
    sequence: input.sequence,
    key: boundedText(input.key, 40) ?? undefined,
    textLength: typeof input.text === "string" ? Array.from(input.text).length : undefined,
    route: input.route,
    status: "requested",
  };
}

export function resetRemoteSupportAuditStateForTests(): void {
  auditedStoppedSessionIds.clear();
  stopAuditInstalled = false;
}
