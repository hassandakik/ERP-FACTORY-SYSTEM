/** Who may see and work on an AI Command Center task, and what a viewer is shown of it. */
import type { Request, Response } from "express";
import { apiError } from "@shared/i18n/serverMessages";
import type { AiAgentApproval } from "@shared/schema";
import { isRecord } from "@shared/typeGuards";
import type { ChatAccess } from "../../chat/chatAccess";
import { redactCostFields } from "../../chat/chatRedaction";
import { HttpError } from "../../lib/httpError";
import { getErrorMessage } from "../../lib/httpHandlers";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";
import { ACTIONS_SHOWING_COSTS } from "../../services/aiAgent/actionParts";
import { loadLanguagePreference } from "../auth/languagePreferenceRoutes";

function stepWithoutCosts(step: unknown): unknown {
  if (!isRecord(step)) return step;
  // Their rates are not named as costs, so nothing of what was sent or answered is shown.
  if (ACTIONS_SHOWING_COSTS.has(String(step.tool))) return { ...step, params: {}, result: undefined };
  return { ...step, result: redactCostFields(step.result) };
}

/**
 * A stored plan as the viewer may see it: step results saved while a user with
 * cost visibility ran the task lose their cost figures for a viewer without it.
 * The lines of an attached purchase order stay on the server.
 */
export function planForViewer(plan: unknown, access: ChatAccess): unknown {
  if (!isRecord(plan)) return plan;
  const { attachment: _attachment, ...shown } = plan;
  if (access.showCosts || !Array.isArray(shown.steps)) return shown;
  return {
    ...shown,
    steps: shown.steps.map(stepWithoutCosts),
  };
}

export const costsHiddenFrom = (approval: { actionType: string }, access: ChatAccess) =>
  !access.showCosts && ACTIONS_SHOWING_COSTS.has(approval.actionType);

/** An approval without its stored request and, for a viewer who may not see costs, without its figures. */
export function approvalForViewer(approval: AiAgentApproval, access: ChatAccess) {
  const { payloadJson: _payload, ...shown } = approval;
  if (!costsHiddenFrom(approval, access)) return shown;
  return { ...shown, actionLabel: approval.actionType, previewJson: apiError("AI_WORKER_COSTS_HIDDEN").message };
}

/** Errors carrying a status answer with it and their message; anything else is a 500. */
export function sendAgentRouteError(res: Response, err: unknown): void {
  const status = err instanceof HttpError ? err.statusCode : 500;
  const message = err instanceof HttpError ? getErrorMessage(err) : "Internal server error";
  res.status(status).json(err instanceof HttpError && err.code ? { code: err.code, message } : { message });
}

/** The signed-in user, company and language, or null after answering that no company is selected. */
export async function agentCaller(req: Request, res: Response) {
  const { currentCompanyId: companyId, userId } = req.session;
  if (companyId && userId) {
    const { preferredLanguage: language } = await loadLanguagePreference(userId);
    return { companyId, userId, language };
  }
  sendNoCompanySelected(res);
  return null;
}
