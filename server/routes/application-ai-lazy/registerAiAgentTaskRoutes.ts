// Extracted from ./registerAiAgentRoutes.ts
import type { Express } from "express";
import { getErrorMessage, sendHttpError, UNEXPECTED_FAILURE } from "../../lib/httpHandlers";
import { db } from "../../db";
import { aiAgentApprovals, aiAgentTasks } from "@shared/schema";
import { desc, eq } from "drizzle-orm";
import { requireAuth, requireNonPOS, requireRole } from "../../auth";
import {
  assertTaskOwner,
  executeStep,
  generateTaskPlan,
  planForViewer,
  type TaskPlan,
} from "../../services/application-ai-lazy/aiAgentRoutesGenerateTaskPlan";
import { resolveChatAccess } from "../../chat/chatAccess";
import { z } from "zod";
import { emptyBody, emptyQuery, stringParam, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

// instruction stays optional: the handler answers its own 400 without it.
const createTaskInput = {
  query: emptyQuery,
  body: z.strictObject({ instruction: z.string().nullable().optional() }),
} satisfies RequestSchemas;

// The handler parses the id itself.
const runTaskInput = {
  params: z.strictObject({ id: stringParam }),
  query: emptyQuery,
  body: emptyBody,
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
        res.json({ ...task, planJson: planForViewer(task.planJson, access), approvals });
      } catch (err: unknown) {
        res
          .status((err as { status?: number }).status ?? 500)
          .json({ message: (err as { status?: number }).status ? getErrorMessage(err) : "Internal server error" });
      }
    }
  );
}

export function registerAiAgentTaskRoutes(app: Express) {
  // ── POST /api/ai-agent/tasks — create task + generate plan ────────────────
  app.post(
    "/api/ai-agent/tasks",
    requireAuth,
    requireNonPOS,
    requireRole("Admin", "Owner", "Manager"),
    validateRequest(createTaskInput),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        const userId = req.session.userId;
        if (!companyId || !userId) return sendNoCompanySelected(res);

        const instruction = String(req.body.instruction || "").trim();
        if (!instruction) return res.status(400).json({ message: "instruction is required" });

        // Generate AI plan
        const plan = await generateTaskPlan(instruction);

        const [task] = await db
          .insert(aiAgentTasks)
          .values({
            companyId,
            userId,
            taskType: plan.taskType,
            userInstruction: instruction,
            status: "planned",
            planJson: plan,
          })
          .returning();

        res.status(201).json({ ...task, plan });
      } catch (err: unknown) {
        res
          .status((err as { status?: number }).status ?? 500)
          .json({ message: (err as { status?: number }).status ? getErrorMessage(err) : "Internal server error" });
      }
    }
  );

  registerAiAgentTaskReadRoutes(app);

  // ── POST /api/ai-agent/tasks/:id/run — execute pending steps ─────────────
  // Runs all consecutive read-only steps, then stops at the first approval step.
  app.post(
    "/api/ai-agent/tasks/:id/run",
    requireAuth,
    requireNonPOS,
    requireRole("Admin", "Owner", "Manager"),
    validateRequest(runTaskInput),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        const userId = req.session.userId;
        if (!companyId || !userId) return sendNoCompanySelected(res);

        const taskId = parseInt(req.params.id);
        if (isNaN(taskId)) return res.status(400).json({ message: "Invalid task id" });

        const task = await assertTaskOwner(taskId, companyId);

        if (["completed", "failed", "cancelled"].includes(task.status)) {
          return res.status(409).json({ message: `Task is already ${task.status}` });
        }
        if (task.status === "waiting_for_approval") {
          return res.status(409).json({ message: "Task is waiting for an approval" });
        }

        const plan = readTaskPlan();
        if (!Array.isArray(plan.steps) || plan.steps.length === 0) {
          await db
            .update(aiAgentTasks)
            .set({ status: "completed", updatedAt: new Date() })
            .where(eq(aiAgentTasks.id, taskId));
          return res.json({ status: "completed", plan });
        }

        // The steps read only what this user may see (role and cost visibility).
        const access = await resolveChatAccess(req);

        // Mark task as running
        await db
          .update(aiAgentTasks)
          .set({ status: "running", updatedAt: new Date() })
          .where(eq(aiAgentTasks.id, taskId));

        let waitingForApproval = false;
        let failedStep = false;
        let approvalId: number | undefined;

        for (const step of plan.steps) {
          if (step.status !== "pending") continue;

          const { step: updatedStep, approvalId: aId } = await executeStep(step, companyId, userId, taskId, access);
          // executeStep() updates `step` in place and returns that same object.

          if (updatedStep.status === "waiting_approval") {
            waitingForApproval = true;
            approvalId = aId;
            break;
          }
          if (updatedStep.status === "failed") {
            failedStep = true;
            break;
          }
        }

        // Check if all steps are done
        const allDone = plan.steps.every((s) =>
          ["completed", "failed", "skipped", "waiting_approval"].includes(s.status)
        );

        const newStatus = deriveTaskStatus();

        const saveTaskProgress = () =>
          db
            .update(aiAgentTasks)
            .set({
              status: newStatus,
              planJson: plan,
              updatedAt: new Date(),
              errorMessage: failedStep
                ? (plan.steps.find((s) => s.status === "failed")?.error ?? "A step failed")
                : null,
            })
            .where(eq(aiAgentTasks.id, taskId));
        await saveTaskProgress();

        res.json({ status: newStatus, plan, approvalId });

        function readTaskPlan() {
          return (task.planJson ?? { steps: [] }) as TaskPlan;
        }

        function deriveTaskStatus() {
          if (failedStep) {
            return "failed";
          } else if (waitingForApproval) {
            return "waiting_for_approval";
          } else if (allDone) {
            return "completed";
          } else {
            return "running";
          }
        }
      } catch (err: unknown) {
        sendTaskError();

        function sendTaskError() {
          res.status((err as { status?: number }).status ?? 500).json({ message: getMessage(err) });
        }
      }
    }
  );
}

function getMessage(err: unknown) {
  return (err as { status?: number }).status ? getErrorMessage(err) : "Internal server error";
}
