// Extracted from ./aiAgentRoutes.ts to keep that module under the source-size cap.
import type { Express, Request, Response } from "express";
import { db } from "../../db";
import { aiAgentApprovals, aiAgentTasks } from "@shared/schema";
import { apiError } from "@shared/i18n/serverMessages";
import { and, eq } from "drizzle-orm";
import { requireAuth, requireNonPOS, requireRole } from "../../auth";
import { agentCaller, costsHiddenFrom, planForViewer } from "./aiAgentTaskAccess";
import { resolveChatAccess } from "../../chat/chatAccess";
import { assertTaskOwner } from "../../services/aiAgent/taskOwner";
import { requireAIActionPermission } from "../../lib/aiActionPermission";
import { HttpError } from "../../lib/httpError";
import { sendHttpError, UNEXPECTED_FAILURE } from "../../lib/httpHandlers";
import { approvedRequest, carryOut } from "../../services/aiAgent/agentActions";
import { claimTask, readPlan, recordAnswer, saveRun } from "../../services/aiAgent/agentRunner";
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

/** The waiting approval with its task and step, or null after answering why it cannot be decided. */
async function openDecision(req: Request, res: Response) {
  const caller = await agentCaller(req, res);
  if (!caller) return null;
  const approvalId = parseInt(req.params.id);
  if (isNaN(approvalId)) throw new HttpError(400, "Invalid approval id");
  const approval = await findCompanyApproval(approvalId, caller.companyId);
  if (!approval) throw new HttpError(404, "Approval not found");
  if (approval.status !== "pending") throw new HttpError(409, `Approval is already ${approval.status}`);
  const task = await assertTaskOwner(approval.taskId, caller.companyId);
  const plan = readPlan(task);
  const step = plan.steps.find((s) => s.approvalId === approvalId && s.status === "waiting_approval");
  if (!step || task.status !== "waiting_for_approval") throw HttpError.coded(409, "AI_WORKER_NOT_WAITING");
  return { approval, task, plan, step, userId: caller.userId, language: caller.language };
}

/** Records the decision once: of two clicks at the same moment, only one goes on. */
async function decide(approvalId: number, taskId: number, status: "approved" | "rejected", userId: string) {
  const decided = await db
    .update(aiAgentApprovals)
    .set({ status, approvedBy: userId, approvedAt: new Date() })
    .where(and(eq(aiAgentApprovals.id, approvalId), eq(aiAgentApprovals.status, "pending")))
    .returning({ id: aiAgentApprovals.id });
  if (decided.length !== 1) throw HttpError.coded(409, "AI_WORKER_NOT_WAITING");
  if (!(await claimTask(taskId, ["waiting_for_approval"]))) throw HttpError.coded(409, "AI_WORKER_NOT_WAITING");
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
        sendHttpError(res, err, UNEXPECTED_FAILURE);
      }
    }
  );

  // ── POST /api/ai-agent/approvals/:id/approve — carry out the action ───────
  app.post(
    "/api/ai-agent/approvals/:id/approve",
    requireAuth,
    requireNonPOS,
    requireRole("Admin", "Owner", "Manager"),
    validateRequest(aiAgentIdActionInput),
    async (req, res) => {
      try {
        const decision = await openDecision(req, res);
        if (!decision) return;
        const denied = await requireAIActionPermission(req, "write");
        if (denied) return res.status(denied.code).json({ message: denied.message });
        const { approval, task, plan, step, userId, language } = decision;
        const access = await resolveChatAccess(req);
        if (costsHiddenFrom(approval, access)) return res.status(403).json(apiError("AI_WORKER_COSTS_HIDDEN"));
        const request = approvedRequest(approval);
        if (!request) return res.status(409).json(apiError("AI_WORKER_OLD_DRAFT"));
        await decide(approval.id, task.id, "approved", userId);

        const answer = await carryOut(req, approval.actionType, request, { taskId: task.id, language });
        const stopped = recordAnswer(step, answer);
        await db
          .update(aiAgentApprovals)
          .set(answer.ok ? { postedAt: new Date() } : { status: "failed" })
          .where(eq(aiAgentApprovals.id, approval.id));
        // "planned": the page asks the worker to go on, or to correct what was refused.
        const status = stopped?.status ?? "planned";
        await saveRun(task.id, { status, plan, errorMessage: stopped?.errorMessage });
        res.json({
          success: answer.ok,
          message: answer.ok ? null : answer.error,
          taskStatus: status,
          plan: planForViewer(plan, access),
        });
      } catch (err: unknown) {
        sendHttpError(res, err, UNEXPECTED_FAILURE);
      }
    }
  );

  // ── POST /api/ai-agent/approvals/:id/reject — do nothing and stop ─────────
  app.post(
    "/api/ai-agent/approvals/:id/reject",
    requireAuth,
    requireNonPOS,
    requireRole("Admin", "Owner", "Manager"),
    validateRequest(aiAgentIdActionInput),
    async (req, res) => {
      try {
        const decision = await openDecision(req, res);
        if (!decision) return;
        const { approval, task, plan, step, userId } = decision;
        await decide(approval.id, task.id, "rejected", userId);
        step.status = "skipped";
        step.error = "Rejected by user";
        await saveRun(task.id, { status: "cancelled", plan });
        res.json({ success: true, taskStatus: "cancelled" });
      } catch (err: unknown) {
        sendHttpError(res, err, UNEXPECTED_FAILURE);
      }
    }
  );
}
