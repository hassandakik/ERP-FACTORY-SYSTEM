import { db } from "../../db";
import { aiAgentApprovals } from "@shared/schema";
import { and, eq } from "drizzle-orm";
import { executeStep, type TaskPlan } from "./aiAgentRoutesGenerateTaskPlan";
import type { ChatAccess } from "../../chat/chatAccess";
import { z } from "zod";
import { emptyBody, emptyQuery, stringParam, type RequestSchemas } from "../../lib/validateRequest";

// The handlers parse the id with parseInt and answer 400 on NaN, so the param stays a string.
export const aiAgentIdActionInput = {
  params: z.strictObject({ id: stringParam }),
  query: emptyQuery,
  body: emptyBody,
} satisfies RequestSchemas;

export async function findCompanyApproval(approvalId: number, companyId: number) {
  const [approval] = await db
    .select()
    .from(aiAgentApprovals)
    .where(and(eq(aiAgentApprovals.id, approvalId), eq(aiAgentApprovals.companyId, companyId)));
  return approval;
}

// Runs the plan's pending steps in order, stopping at the first one that
// waits for approval or fails.
export async function runPendingSteps(
  plan: TaskPlan,
  companyId: number,
  userId: string,
  taskId: number,
  access: ChatAccess
): Promise<void> {
  for (const step of plan.steps) {
    if (step.status !== "pending") continue;

    const { step: updatedStep } = await executeStep(step, companyId, userId, taskId, access);
    // executeStep() updates `step` in place and returns that same object.

    if (updatedStep.status === "waiting_approval") break;
    if (updatedStep.status === "failed") break;
  }
}

export function planTaskStatus(plan: TaskPlan): "failed" | "waiting_for_approval" | "completed" | "running" {
  const allDone = plan.steps.every((s) => ["completed", "failed", "skipped", "waiting_approval"].includes(s.status));
  const hasFailed = plan.steps.some((s) => s.status === "failed");
  const hasWaiting = plan.steps.some((s) => s.status === "waiting_approval");
  return hasFailed ? "failed" : hasWaiting ? "waiting_for_approval" : allDone ? "completed" : "running";
}
