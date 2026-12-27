// Extracted from ./aiAgentRoutes.ts to keep that module under the source-size cap.
import type { Express, Response } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { db } from "../../db";
import { aiAgentApprovals, aiAgentTasks } from "@shared/schema";
import { and, eq } from "drizzle-orm";
import { requireAuth, requireNonPOS, requireRole } from "../../auth";
import {
  assertTaskOwner,
  executeStep,
  type TaskPlan,
} from "../../services/application-ai-lazy/aiAgentRoutesGenerateTaskPlan";
import { resolveChatAccess, type ChatAccess } from "../../chat/chatAccess";
import { registerAiAgentTaskRoutes } from "./registerAiAgentTaskRoutes";
import { z } from "zod";
import { emptyBody, emptyQuery, stringParam, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

// The handlers parse the id with parseInt and answer 400 on NaN, so the param stays a string.
const aiAgentIdActionInput = {
  params: z.strictObject({ id: stringParam }),
  query: emptyQuery,
  body: emptyBody,
} satisfies RequestSchemas;

async function findCompanyApproval(approvalId: number, companyId: number) {
  const [approval] = await db
    .select()
    .from(aiAgentApprovals)
    .where(and(eq(aiAgentApprovals.id, approvalId), eq(aiAgentApprovals.companyId, companyId)));
  return approval;
}

// Errors carrying a status answer with it and their message; anything else is a 500.
function sendAgentRouteError(res: Response, err: unknown): void {
  res
    .status((err as { status?: number }).status ?? 500)
    .json({ message: (err as { status?: number }).status ? getErrorMessage(err) : "Internal server error" });
}

// Runs the plan's pending steps in order, stopping at the first one that
// waits for approval or fails.
async function runPendingSteps(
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

function planTaskStatus(plan: TaskPlan): "failed" | "waiting_for_approval" | "completed" | "running" {
  const allDone = plan.steps.every((s) => ["completed", "failed", "skipped", "waiting_approval"].includes(s.status));
  const hasFailed = plan.steps.some((s) => s.status === "failed");
  const hasWaiting = plan.steps.some((s) => s.status === "waiting_approval");
  return hasFailed ? "failed" : hasWaiting ? "waiting_for_approval" : allDone ? "completed" : "running";
}

// ── Route registration ────────────────────────────────────────────────────────
export function registerAiAgentRoutes(app: Express) {
  registerAiAgentTaskRoutes(app);

  // ── DELETE /api/ai-agent/tasks/:id — cancel task ─────────────────────────
  app.delete(
    "/api/ai-agent/tasks/:id",
    requireAuth,
    requireNonPOS,
    requireRole("Admin", "Owner", "Manager"),
    validateRequest(aiAgentIdActionInput),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return sendNoCompanySelected(res);

        const taskId = parseInt(req.params.id);
        if (isNaN(taskId)) return res.status(400).json({ message: "Invalid task id" });

        await assertTaskOwner(taskId, companyId);

        await db
          .update(aiAgentTasks)
          .set({ status: "cancelled", updatedAt: new Date() })
          .where(eq(aiAgentTasks.id, taskId));

        res.json({ success: true });
      } catch (err: unknown) {
        sendAgentRouteError(res, err);
      }
    }
  );

  // ── POST /api/ai-agent/approvals/:id/approve ─────────────────────────────
  app.post(
    "/api/ai-agent/approvals/:id/approve",
    requireAuth,
    requireNonPOS,
    requireRole("Admin", "Owner", "Manager"),
    validateRequest(aiAgentIdActionInput),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        const userId = req.session.userId;
        if (!companyId || !userId) return sendNoCompanySelected(res);

        const approvalId = parseInt(req.params.id);
        if (isNaN(approvalId)) return res.status(400).json({ message: "Invalid approval id" });

        const approval = await findCompanyApproval(approvalId, companyId);

        if (!approval) return res.status(404).json({ message: "Approval not found" });
        if (approval.status !== "pending")
          return res.status(409).json({ message: `Approval is already ${approval.status}` });

        // Mark approved
        await db
          .update(aiAgentApprovals)
          .set({
            status: "approved",
            approvedBy: userId,
            approvedAt: new Date(),
          })
          .where(eq(aiAgentApprovals.id, approvalId));

        // Mark the waiting step as completed and continue the task
        const task = await assertTaskOwner(approval.taskId, companyId);
        const plan = (task.planJson ?? { steps: [] }) as TaskPlan;

        const waitingStep = plan.steps.find((s) => s.approvalId === approvalId);
        if (waitingStep) {
          waitingStep.status = "completed";
          waitingStep.completedAt = new Date().toISOString();
        }

        // Check if there are more pending steps
        const hasMore = plan.steps.some((s) => s.status === "pending");

        // If more steps, run them now
        if (hasMore) {
          await runPendingSteps(plan, companyId, userId, approval.taskId, await resolveChatAccess(req));
        }

        const finalStatus = planTaskStatus(plan);

        await db
          .update(aiAgentTasks)
          .set({
            status: finalStatus,
            planJson: plan,
            updatedAt: new Date(),
          })
          .where(eq(aiAgentTasks.id, approval.taskId));

        res.json({ success: true, taskStatus: finalStatus, plan });
      } catch (err: unknown) {
        sendAgentRouteError(res, err);
      }
    }
  );

  // ── POST /api/ai-agent/approvals/:id/reject ───────────────────────────────
  app.post(
    "/api/ai-agent/approvals/:id/reject",
    requireAuth,
    requireNonPOS,
    requireRole("Admin", "Owner", "Manager"),
    validateRequest(aiAgentIdActionInput),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        const userId = req.session.userId;
        if (!companyId || !userId) return sendNoCompanySelected(res);

        const approvalId = parseInt(req.params.id);
        if (isNaN(approvalId)) return res.status(400).json({ message: "Invalid approval id" });

        const approval = await findCompanyApproval(approvalId, companyId);

        if (!approval) return res.status(404).json({ message: "Approval not found" });
        if (approval.status !== "pending")
          return res.status(409).json({ message: `Approval is already ${approval.status}` });

        await db
          .update(aiAgentApprovals)
          .set({
            status: "rejected",
            approvedBy: userId,
            approvedAt: new Date(),
          })
          .where(eq(aiAgentApprovals.id, approvalId));

        // Mark the waiting step as skipped and fail the task gracefully
        const task = await assertTaskOwner(approval.taskId, companyId);
        const plan = (task.planJson ?? { steps: [] }) as TaskPlan;

        const waitingStep = plan.steps.find((s) => s.approvalId === approvalId);
        if (waitingStep) {
          waitingStep.status = "skipped";
          waitingStep.error = "Rejected by user";
        }

        await db
          .update(aiAgentTasks)
          .set({
            status: "cancelled",
            planJson: plan,
            updatedAt: new Date(),
          })
          .where(eq(aiAgentTasks.id, approval.taskId));

        res.json({ success: true, taskStatus: "cancelled" });
      } catch (err: unknown) {
        sendAgentRouteError(res, err);
      }
    }
  );
}
