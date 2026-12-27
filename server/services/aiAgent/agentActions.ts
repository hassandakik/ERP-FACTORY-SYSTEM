/** Prepares and carries out the AI worker's actions; see erpRequest.ts for how they are sent. */
import type { ApplicationLanguage } from "@shared/applicationLanguageContract";
import type { Request } from "express";
import { z } from "zod";
import { aiAgentApprovals } from "@shared/schema";
import { db } from "../../db";
import { logAIAction } from "../../lib/aiActionPermission";
import { AgentActionError, type ActionContext, type PreparedAction } from "./agentTypes";
import { sendErpRequest, type ErpAnswer } from "./erpRequest";
import { MASTER_DATA_ACTIONS } from "./masterDataActions";
import { MONEY_AND_STOCK_ACTIONS } from "./moneyAndStockActions";

const ACTIONS = new Map([...MASTER_DATA_ACTIONS, ...MONEY_AND_STOCK_ACTIONS].map((action) => [action.name, action]));

export const isAgentAction = (tool: string) => ACTIONS.has(tool);

/** The checked action, or why it cannot be done, in words the worker can act on. */
export async function prepareAction(
  tool: string,
  params: Record<string, unknown>,
  context: ActionContext
): Promise<PreparedAction | { error: string }> {
  const action = ACTIONS.get(tool);
  try {
    if (!action) throw new AgentActionError(`Unknown tool: ${tool}`);
    return await action.prepare(params, context);
  } catch (error) {
    if (error instanceof AgentActionError) return { error: error.message };
    if (error instanceof z.ZodError) {
      return { error: error.issues.map((issue) => `${issue.path.join(".") || "params"}: ${issue.message}`).join("; ") };
    }
    throw error;
  }
}

/** Carries out an action as the signed-in user and records it in the AI action log. */
export async function carryOut(
  req: Request,
  tool: string,
  request: PreparedAction["request"],
  { taskId, language }: { taskId: number; language: ApplicationLanguage }
): Promise<ErpAnswer> {
  const answer = await sendErpRequest(req, request, language);
  await logAIAction({
    req,
    actionType: "write",
    actionName: `agent_${tool}`,
    inputJson: { taskId, method: request.method, path: request.path },
    outputJson: answer.ok ? null : { error: answer.error },
    status: answer.ok ? "success" : "error",
  });
  return answer;
}

export async function requestApproval(
  owner: { taskId: number; companyId: number; userId: string },
  tool: string,
  request: PreparedAction["request"],
  { label, preview }: NonNullable<PreparedAction["approval"]>
): Promise<number> {
  const [approval] = await db
    .insert(aiAgentApprovals)
    .values({
      ...owner,
      actionType: tool,
      actionLabel: label,
      previewJson: preview,
      payloadJson: { request },
      status: "pending",
    })
    .returning({ id: aiAgentApprovals.id });
  return approval.id;
}

const storedPayload = z.object({
  request: z.object({
    method: z.enum(["POST", "PUT", "PATCH", "DELETE"]),
    path: z.templateLiteral(["/api/", z.string()]),
    body: z.record(z.string(), z.unknown()).optional(),
  }),
});

/** What an approval will send; null for drafts made before the worker could save them. */
export function approvedRequest(approval: {
  actionType: string;
  payloadJson: unknown;
}): PreparedAction["request"] | null {
  const parsed = storedPayload.safeParse(approval.payloadJson);
  return parsed.success && isAgentAction(approval.actionType) ? parsed.data.request : null;
}
