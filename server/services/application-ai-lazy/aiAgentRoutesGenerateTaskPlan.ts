// Extracted from server/routes/application-ai-lazy/aiAgentRoutes.ts to keep that module under the source-size cap.
import { db } from "../../db";
import { aiAgentApprovals, aiAgentTasks } from "@shared/schema";
import { and, eq } from "drizzle-orm";
import { runTool, TOOL_REGISTRY, TOOL_REGISTRY_MAP } from "../../aiAgentTools";
import { callAIWithFallback, getSelectedAIProvider, type VendorCallDeps } from "../../chat/aiProviders";
import type { ChatAccess } from "../../chat/chatAccess";
import { redactCostFields } from "../../chat/chatRedaction";

// ── Types ─────────────────────────────────────────────────────────────────────
interface PlanStep {
  id: string;
  name: string;
  tool: string;
  params: Record<string, unknown>;
  requiresApproval: boolean;
  status: "pending" | "running" | "completed" | "failed" | "waiting_approval" | "skipped";
  result?: unknown;
  error?: string;
  approvalId?: number;
  startedAt?: string;
  completedAt?: string;
}

export interface TaskPlan {
  taskType: string;
  description: string;
  steps: PlanStep[];
}

// ── AI plan generation ────────────────────────────────────────────────────────
const TOOL_LIST = TOOL_REGISTRY.map(
  (t) => `  - ${t.name} (${t.type}${t.requiresApproval ? ", needs approval" : ""}): ${t.description}`
).join("\n");

const PLAN_SYSTEM_PROMPT = `You are an ERP operations planning assistant. Generate a structured task plan as valid JSON given a user instruction.

Available tools:
${TOOL_LIST}

Rules:
- Read tools run immediately, no approval.
- Draft tools create a preview that the user must approve before anything is written.
- Keep the plan to ≤6 steps, focused and minimal.
- If the instruction is a general question (no write intent), use only read tools.
- Return ONLY a JSON object — no markdown, no explanation.

Required output format:
{
  "taskType": "short_snake_case_identifier",
  "description": "One-sentence description of what will be done",
  "steps": [
    {
      "id": "step_1",
      "name": "Human-readable step name",
      "tool": "toolName",
      "params": {},
      "requiresApproval": false,
      "status": "pending"
    }
  ]
}`;

/** The model's reply as a plan object, tolerating code fences or text around the JSON. */
function parsePlanReply(reply: string): RawTaskPlan | null {
  const text = reply.replace(/```json\n?|\n?```/g, "").trim();
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const parsed = JSON.parse(text.slice(start, end + 1)) as RawTaskPlan;
    return parsed.taskType && Array.isArray(parsed.steps) ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Plans go through the chat's shared vendor caller, so the provider setting,
 * fallback order and vendor payload redaction (secrets removed, contact
 * details masked) are the same as for the chat assistant.
 */
export async function generateTaskPlan(instruction: string, vendor: VendorCallDeps = {}): Promise<TaskPlan> {
  const userPrompt = `User instruction: "${instruction}"`;

  try {
    const provider = await getSelectedAIProvider();
    const { response } = await callAIWithFallback(provider, PLAN_SYSTEM_PROMPT, [], userPrompt, vendor);
    const parsed = parsePlanReply(response);
    if (parsed) return normalise(parsed);
  } catch {
    // No provider configured or every provider failed: use the fallback plan.
  }

  // Fallback: no AI key or parse failed
  return {
    taskType: "general_inquiry",
    description: instruction.slice(0, 120),
    steps: [
      {
        id: "step_1",
        name: "Get business overview and alerts",
        tool: "getBusinessAlerts",
        params: {},
        requiresApproval: false,
        status: "pending",
      },
    ],
  };
}

// Raw plan JSON from the model (or JSON.parse): unvalidated, so every field is
// unknown and asserted at the boundary below. Assertions preserve the current
// runtime values exactly rather than coercing them.
type RawPlanStep = {
  id?: unknown;
  name?: unknown;
  tool?: unknown;
  params?: unknown;
  requiresApproval?: unknown;
};

type RawTaskPlan = {
  taskType?: unknown;
  description?: unknown;
  steps?: unknown;
};

function normalise(raw: RawTaskPlan): TaskPlan {
  const steps = (raw.steps || []) as RawPlanStep[];
  return {
    taskType: String(raw.taskType || "general"),
    description: String(raw.description || ""),
    steps: steps.slice(0, 6).map((s: RawPlanStep, i: number) => {
      const toolDef = TOOL_REGISTRY_MAP.get(s.tool as string);
      return {
        id: (s.id || `step_${i + 1}`) as string,
        name: (s.name || s.tool) as string,
        tool: s.tool as string,
        params: (s.params || {}) as Record<string, unknown>,
        requiresApproval: toolDef?.requiresApproval ?? (s.requiresApproval as boolean | undefined) ?? false,
        status: "pending",
      } satisfies PlanStep;
    }),
  };
}

/**
 * A stored plan as the viewer may see it: step results saved while a user with
 * cost visibility ran the task lose their cost figures for a viewer without it.
 */
export function planForViewer<T>(plan: T, access: ChatAccess): T {
  if (access.showCosts || !plan || typeof plan !== "object") return plan;
  const steps = (plan as { steps?: unknown }).steps;
  if (!Array.isArray(steps)) return plan;
  return {
    ...plan,
    steps: steps.map((step: PlanStep) =>
      step.result === undefined ? step : { ...step, result: redactCostFields(step.result) }
    ),
  };
}

// ── Ownership guard ───────────────────────────────────────────────────────────
export async function assertTaskOwner(taskId: number, companyId: number) {
  const [task] = await db
    .select()
    .from(aiAgentTasks)
    .where(and(eq(aiAgentTasks.id, taskId), eq(aiAgentTasks.companyId, companyId)));
  if (!task) {
    const err = new Error("Task not found");
    (err as { status?: number }).status = 404;
    throw err;
  }
  return task;
}

// ── Step executor — runs one step ─────────────────────────────────────────────
export async function executeStep(
  step: PlanStep,
  companyId: number,
  userId: string,
  taskId: number,
  access: ChatAccess
): Promise<{ step: PlanStep; approvalId?: number }> {
  step.status = "running";
  step.startedAt = new Date().toISOString();

  const result = await runTool(companyId, userId, step.tool, step.params, access);

  if (!result.ok) {
    step.status = "failed";
    step.error = result.error;
    step.completedAt = new Date().toISOString();
    return { step };
  }

  if (result.requiresApproval) {
    // Create approval row and pause
    const [approval] = await db
      .insert(aiAgentApprovals)
      .values({
        taskId,
        companyId,
        userId,
        actionType: result.actionType || step.tool,
        actionLabel: result.actionLabel || step.name,
        payloadJson: result.payloadJson ?? null,
        previewJson: result.previewJson ?? null,
        status: "pending",
      })
      .returning();

    step.status = "waiting_approval";
    step.result = result.data;
    step.approvalId = approval.id;
    step.completedAt = new Date().toISOString();
    return { step, approvalId: approval.id };
  }

  step.status = "completed";
  step.result = result.data;
  step.completedAt = new Date().toISOString();
  return { step };
}
