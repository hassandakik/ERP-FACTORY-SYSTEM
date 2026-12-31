import type { Request } from "express";
import { SecurityFault } from "hmd-system-connector/security";
import { HttpError } from "../../../lib/httpError";
import { logger } from "../../../lib/logger";
import { personalSession } from "../isolatedBrowser";
import { connectorPeople } from "./connectorPeople";
import { mayOpenEveryCompany } from "./connectorSwitchRight";
import { currentConnector } from "./currentConnector";
import { changeConnectorSwitch, readConnectorSwitch } from "./liveSwitch";

/** Everything the admin screen shows, for the company the administrator has open. */
export async function connectorOverview(companyId: number) {
  const state = currentConnector();
  const [{ enabled, changedAt }, people] = await Promise.all([readConnectorSwitch(), connectorPeople(companyId)]);
  const ready = state.status === "ready" ? state.connector : null;
  return {
    status: state.status,
    enabled,
    changedAt,
    address: ready?.address ?? null,
    clientIds: ready?.clientIds ?? [],
    toolCount: ready?.toolCount ?? 0,
    people,
  };
}

function readyConnector() {
  const state = currentConnector();
  if (state.status !== "ready") throw HttpError.coded(409, "AI_CONNECTOR_UNAVAILABLE");
  return state.connector;
}

export async function switchConnector(userId: string, enabled: boolean) {
  if (enabled && !(await mayOpenEveryCompany(userId))) throw HttpError.coded(403, "AI_CONNECTOR_NOT_EVERY_COMPANY");
  await changeConnectorSwitch(readyConnector().store, enabled, userId);
  logger.warn("[AiConnector] Switch changed", { enabled, actorId: userId });
}

/** Names a person or takes them off. The connector checks the administrator again in its own transaction. */
export async function changeConnectorAccess(req: Request, employeeId: string, enabled: boolean) {
  const connector = readyConnector();
  const actorId = req.session.userId;
  if (enabled && employeeId === actorId) throw HttpError.coded(403, "AI_CONNECTOR_OWN_ACCESS");
  await personalSession(req).catch(() => {
    throw HttpError.coded(403, "AI_CONNECTOR_SIGN_IN_AGAIN");
  });
  try {
    await connector.setEnrollment(req, employeeId, enabled);
  } catch (error) {
    if (error instanceof SecurityFault && error.code === "access_denied")
      throw HttpError.coded(403, "AI_CONNECTOR_NOT_YOUR_COMPANIES");
    throw error;
  }
  logger.warn("[AiConnector] Access changed", { enabled, employeeId, actorId });
}
