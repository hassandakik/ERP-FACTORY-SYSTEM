// Extracted from ./registerAiAgentRoutes.ts
import type { Express } from "express";
import { sendHttpError, UNEXPECTED_FAILURE } from "../../lib/httpHandlers";
import { db } from "../../db";
import { aiAgentApprovals, aiAgentTasks } from "@shared/schema";
import { apiError } from "@shared/i18n/serverMessages";
import { desc, eq } from "drizzle-orm";
import { requireAuth, requireNonPOS, requireRole } from "../../auth";
import { agentCaller, approvalForViewer, planForViewer } from "./aiAgentTaskAccess";
import { getAvailableProviders } from "../../chat/aiProviders";
import { resolveChatAccess } from "../../chat/chatAccess";
import { assertTaskOwner } from "../../services/aiAgent/taskOwner";
import { requireAIActionPermission } from "../../lib/aiActionPermission";
import { addUserReply, claimTask, readPlan, runClaimedTask, saveRun } from "../../services/aiAgent/agentRunner";
import { purchaseAttachmentSchema } from "../../services/aiAgent/purchaseAttachment";
import type { TaskPlan } from "../../services/aiAgent/agentTypes";
import { z } from "zod";
import {
  emptyQuery,
  stringParam,
  validateRequest,
  validatedInput,
  type RequestSchemas,
} from "../../lib/validateRequest";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

const MAX_INSTRUCTION = 10_000;

// instruction stays optional: the handler answers its own 400 without it.
const createTaskInput = {
  query: emptyQuery,
  body: z.strictObject({
    instruction: z.string().max(MAX_INSTRUCTION).nullable().optional(),
    // The purchase order read from an attached file by POST /api/chatbot/parse-po-file.
    attachment: purchaseAttachmentSchema.optional(),
  }),
} satisfies RequestSchemas;

// The handler parses the id itself. `message` carries on a finished job.
const runTaskInput = {
  params: z.strictObject({ id: stringParam }),
  query: emptyQuery,
  body: z.strictObject({ message: z.string().trim().min(1).max(MAX_INSTRUCTION).optional() }),
} satisfies RequestSchemas;

function registerAiAgentTaskReadRoutes(app: Express) {
  // ── GET /api/ai-agent/tasks — list tasks ─────────────────────────────────
  app.get(
    "/api/ai-agent/tasks",
    requireAuth,
    requireNonPOS,
    requireRole("Admin", "Owner", "Manager"),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return sendNoCompanySelected(res);

        const tasks = await db
          .select()
          .from(aiAgentTasks)
          .where(eq(aiAgentTasks.companyId, companyId))
          .orderBy(desc(aiAgentTasks.createdAt))
          .limit(50);

        const access = await resolveChatAccess(req);
        res.json(tasks.map((task) => ({ ...task, planJson: planForViewer(task.planJson, access) })));
      } catch (error: unknown) {
        sendHttpError(res, error, UNEXPECTED_FAILURE);
      }
    }
  );

  // ── GET /api/ai-agent/tasks/:id — task detail + approvals ────────────────
  app.get(
    "/api/ai-agent/tasks/:id",
    requireAuth,
    requireNonPOS,
    requireRole("Admin", "Owner", "Manager"),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return sendNoCompanySelected(res);

        const taskId = parseInt(req.params.id);
        if (isNaN(taskId)) return res.status(400).json({ message: "Invalid task id" });

        const task = await assertTaskOwner(taskId, companyId);

        const approvals = await db
          .select()
          .from(aiAgentApprovals)
          .where(eq(aiAgentApprovals.taskId, taskId))
          .orderBy(desc(aiAgentApprovals.createdAt));

        const access = await resolveChatAccess(req);
        const shown = approvals.map((approval) => approvalForViewer(approval, access));
        res.json({ ...task, planJson: planForViewer(task.planJson, access), approvals: shown });
      } catch (err: unknown) {
        sendHttpError(res, err, UNEXPECTED_FAILURE);
      }
    }
  );
}

export function registerAiAgentTaskRoutes(app: Express) {
  // ── POST /api/ai-agent/tasks — give the AI worker a job ──────────────────
  app.post(
    "/api/ai-agent/tasks",
    requireAuth,
    requireNonPOS,
    requireRole("Admin", "Owner", "Manager"),
    validateRequest(createTaskInput),
    async (req, res) => {
      try {
        const caller = await agentCaller(req, res);
        if (!caller) return;
        const { body } = validatedInput(req, createTaskInput);
        const instruction = (body.instruction ?? "").trim();
        if (!instruction) return res.status(400).json({ message: "instruction is required" });
        const denied = await requireAIActionPermission(req, "write");
        if (denied) return res.status(denied.code).json({ message: denied.message });
        if (getAvailableProviders().length === 0) {
          return res.status(409).json(apiError("AI_WORKER_NOT_SET_UP"));
        }

        const plan: TaskPlan = { taskType: "general", description: "", steps: [], attachment: body.attachment };
        const [task] = await db
          .insert(aiAgentTasks)
          .values({
            companyId: caller.companyId,
            userId: caller.userId,
            taskType: plan.taskType,
            userInstruction: instruction,
            status: "planned",
            planJson: plan,
          })
          .returning();
        res.status(201).json({ ...task, planJson: planForViewer(plan, await resolveChatAccess(req)) });
      } catch (err: unknown) {
        sendHttpError(res, err, UNEXPECTED_FAILURE);
      }
    }
  );

  registerAiAgentTaskReadRoutes(app);

  // ── POST /api/ai-agent/tasks/:id/run — work on the job ───────────────────
  // Answers "planned" when there is more to do: the page then asks again.
  app.post(
    "/api/ai-agent/tasks/:id/run",
    requireAuth,
    requireNonPOS,
    requireRole("Admin", "Owner", "Manager"),
    validateRequest(runTaskInput),
    async (req, res) => {
      try {
        const caller = await agentCaller(req, res);
        if (!caller) return;
        const { params, body } = validatedInput(req, runTaskInput);
        const taskId = parseInt(params.id);
        if (isNaN(taskId)) return res.status(400).json({ message: "Invalid task id" });
        const denied = await requireAIActionPermission(req, "write");
        if (denied) return res.status(denied.code).json({ message: denied.message });

        await assertTaskOwner(taskId, caller.companyId);
        const claimed = await claimTask(
          taskId,
          body.message ? ["planned", "completed", "failed", "cancelled"] : ["planned"]
        );
        if (!claimed) return res.status(409).json(apiError("AI_WORKER_BUSY"));
        // Read again now that no other request can change it.
        const current = await assertTaskOwner(taskId, caller.companyId);
        if (body.message) {
          const plan = readPlan(current);
          addUserReply(plan, body.message);
          current.planJson = plan;
          await saveRun(taskId, { status: "running", plan });
        }

        const access = await resolveChatAccess(req);
        const outcome = await runClaimedTask({ req, ...caller, access }, current);
        res.json({ status: outcome.status, plan: planForViewer(outcome.plan, access) });
      } catch (err: unknown) {
        sendHttpError(res, err, UNEXPECTED_FAILURE);
      }
    }
  );
}
