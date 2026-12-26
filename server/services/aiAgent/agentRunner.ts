/**
 * Runs the AI worker: ask for the next step, do it, save it, repeat, until the
 * job is finished, needs an approval, fails, or this request has run long
 * enough. In that last case the task goes back to "planned" and the page asks
 * for more, so no request stays open for minutes and every step is visible.
 */
import type { ApplicationLanguage } from "@shared/applicationLanguageContract";
import { formatServerMessage } from "@shared/i18n/serverMessages";
import type { Request } from "express";
import { and, eq, lt, or } from "drizzle-orm";
import { aiAgentTasks, type AiAgentTask } from "@shared/schema";
import type { ChatAccess } from "../../chat/chatAccess";
import type { VendorCallDeps } from "../../chat/aiProviders";
import { db } from "../../db";
import { getErrorMessage } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { carryOut, isAgentAction, prepareAction, requestApproval } from "./agentActions";
import { askNextStep, type NextStep } from "./agentNextStep";
import { runAgentRead } from "./agentReads";
import { AGENT_REPLY, USER_REPLY, type PlanStep, type TaskPlan } from "./agentTypes";

/** A request stops starting new steps after this long. */
const RUN_BUDGET_MS = 20_000;
/** Longer than any single step can take; after it, a run is taken to have been cut off. */
const RUN_LEASE_MS = 5 * 60_000;
const MAX_STEPS = 80;
const MAX_FAILURES_IN_A_ROW = 4;

export type TaskStatus = "planned" | "running" | "waiting_for_approval" | "completed" | "failed" | "cancelled";

export interface RunnerContext {
  req: Request;
  companyId: number;
  userId: string;
  language: ApplicationLanguage;
  access: ChatAccess;
  vendor?: VendorCallDeps;
}

export interface RunOutcome {
  status: TaskStatus;
  plan: TaskPlan;
  errorMessage?: string | null;
}

const now = () => new Date().toISOString();

export function readPlan(task: Pick<AiAgentTask, "planJson">): TaskPlan {
  const plan = task.planJson as Partial<TaskPlan> | null;
  return { taskType: "general", description: "", ...plan, steps: Array.isArray(plan?.steps) ? plan.steps : [] };
}

function newStep(plan: TaskPlan, step: Pick<PlanStep, "name" | "tool"> & Partial<PlanStep>): PlanStep {
  const added: PlanStep = {
    id: `step_${plan.steps.length + 1}`,
    params: {},
    requiresApproval: false,
    status: "completed",
    startedAt: now(),
    ...step,
  };
  plan.steps.push(added);
  return added;
}

/** Carries a finished job on. An approval left open when it was cancelled is over. */
export function addUserReply(plan: TaskPlan, message: string): void {
  for (const step of plan.steps) if (step.status === "waiting_approval") finishStep(step, { status: "skipped" });
  newStep(plan, { name: message, tool: USER_REPLY, completedAt: now() });
}

function finishStep(step: PlanStep, outcome: Partial<PlanStep> & Pick<PlanStep, "status">): void {
  Object.assign(step, outcome, { completedAt: now() });
}

/**
 * Takes the task for this request, so two tabs cannot do the same work twice.
 * A run that was cut off can be taken again once its lease is over.
 */
export async function claimTask(taskId: number, from: TaskStatus[]): Promise<boolean> {
  const startable = from.map((status) => eq(aiAgentTasks.status, status));
  const cutOff = and(
    eq(aiAgentTasks.status, "running"),
    lt(aiAgentTasks.updatedAt, new Date(Date.now() - RUN_LEASE_MS))
  );
  const claimed = await db
    .update(aiAgentTasks)
    .set({ status: "running", updatedAt: new Date(), errorMessage: null })
    .where(and(eq(aiAgentTasks.id, taskId), or(...startable, cutOff)))
    .returning({ id: aiAgentTasks.id });
  return claimed.length === 1;
}

/** Saves a claimed task; false when the user cancelled it meanwhile. */
export async function saveRun(taskId: number, outcome: RunOutcome): Promise<boolean> {
  const saved = await db
    .update(aiAgentTasks)
    .set({
      status: outcome.status,
      planJson: outcome.plan,
      errorMessage: outcome.errorMessage ?? null,
      updatedAt: new Date(),
    })
    .where(and(eq(aiAgentTasks.id, taskId), eq(aiAgentTasks.status, "running")))
    .returning({ id: aiAgentTasks.id });
  return saved.length === 1;
}

function failuresInARow(plan: TaskPlan): number {
  const lastGood = plan.steps.findLastIndex((step) => step.status !== "failed");
  return plan.steps.length - 1 - lastGood;
}

/** Does one step. Returns the status the task stops at, or null to go on. */
async function doStep(
  context: RunnerContext,
  taskId: number,
  plan: TaskPlan,
  step: PlanStep
): Promise<Pick<RunOutcome, "status" | "errorMessage"> | null> {
  if (!isAgentAction(step.tool)) {
    const read = await runAgentRead(step.tool, step.params, context);
    finishStep(step, read.ok ? { status: "completed", result: read.data } : { status: "failed", error: read.error });
    return null;
  }
  const action = await prepareAction(step.tool, step.params, {
    companyId: context.companyId,
    language: context.language,
    showCosts: context.access.showCosts,
    attachment: plan.attachment,
  });
  if ("error" in action) {
    finishStep(step, { status: "failed", error: action.error });
    return null;
  }
  if (action.approval) {
    const owner = { taskId, companyId: context.companyId, userId: context.userId };
    step.approvalId = await requestApproval(owner, step.tool, action.request, action.approval);
    step.requiresApproval = true;
    step.status = "waiting_approval";
    return { status: "waiting_for_approval" };
  }
  const answer = await carryOut(context.req, step.tool, action.request, { taskId, language: context.language });
  return recordAnswer(step, answer);
}

/** Records what the ERP answered. An unknown outcome stops the job, so nothing is saved twice. */
export function recordAnswer(
  step: PlanStep,
  answer: Awaited<ReturnType<typeof carryOut>>
): Pick<RunOutcome, "status" | "errorMessage"> | null {
  if (answer.ok) {
    finishStep(step, { status: "completed", result: answer.data });
    return null;
  }
  finishStep(step, { status: "failed", error: answer.error });
  return answer.uncertain ? { status: "failed", errorMessage: answer.error } : null;
}

async function safeStep(context: RunnerContext, taskId: number, plan: TaskPlan, step: PlanStep) {
  try {
    return await doStep(context, taskId, plan, step);
  } catch (error) {
    logger.error("[AiAgent] step failed", { taskId, tool: step.tool, error: getErrorMessage(error) });
    finishStep(step, { status: "failed", error: formatServerMessage("AI_WORKER_STEP_FAILED", context.language) });
    return null;
  }
}

type Decision = { next: NextStep } | { error: string };

async function decide(context: RunnerContext, instruction: string, plan: TaskPlan): Promise<Decision> {
  try {
    // One more try when the model's answer was not readable.
    const next =
      (await askNextStep(instruction, plan, context.vendor)) ?? (await askNextStep(instruction, plan, context.vendor));
    return next ? { next } : { error: formatServerMessage("AI_WORKER_UNREADABLE", context.language) };
  } catch (error) {
    logger.error("[AiAgent] no AI service answered", { error: getErrorMessage(error) });
    return { error: formatServerMessage("AI_WORKER_NO_ANSWER", context.language) };
  }
}

/** Steps left "running" by a run that was cut off have an unknown outcome; say so rather than repeat them. */
function closeCutOffSteps(plan: TaskPlan, language: ApplicationLanguage): void {
  for (const step of plan.steps) {
    if (step.status === "running") {
      finishStep(step, {
        status: "failed",
        error: formatServerMessage("AI_WORKER_CUT_OFF", language),
      });
    }
  }
}

/** Why the job cannot go on, whatever the model would say next; null when it can. */
function limitReached(plan: TaskPlan, language: ApplicationLanguage): Omit<RunOutcome, "plan"> | null {
  if (plan.steps.length >= MAX_STEPS) {
    return { status: "failed", errorMessage: formatServerMessage("AI_WORKER_TOO_LONG", language) };
  }
  if (failuresInARow(plan) < MAX_FAILURES_IN_A_ROW) return null;
  return { status: "failed", errorMessage: plan.steps.at(-1)?.error };
}

/** Decides and does the next step. Returns what the job stops with, or null to go on. */
async function takeStep(
  context: RunnerContext,
  task: AiAgentTask,
  plan: TaskPlan
): Promise<Omit<RunOutcome, "plan"> | null> {
  const limit = limitReached(plan, context.language);
  if (limit) return limit;
  const decision = await decide(context, task.userInstruction, plan);
  if ("error" in decision) return { status: "failed", errorMessage: decision.error };
  if ("reply" in decision.next) {
    newStep(plan, { name: decision.next.reply, tool: AGENT_REPLY, completedAt: now() });
    return { status: "completed" };
  }
  const { say, tool, params } = decision.next;
  const step = newStep(plan, { name: say || tool, tool, params, status: "running" });
  // Saved before it is done: a cancelled job stops here, and the page shows what is happening.
  if (!(await saveRun(task.id, { status: "running", plan }))) return { status: "cancelled" };
  const stopped = await safeStep(context, task.id, plan, step);
  // Saved at once: a finished step must not look cut off if this request dies while the model thinks.
  if (stopped || (await saveRun(task.id, { status: "running", plan }))) return stopped;
  return { status: "cancelled" };
}

/** Runs a task the caller has already claimed. */
export async function runClaimedTask(context: RunnerContext, task: AiAgentTask): Promise<RunOutcome> {
  const plan = readPlan(task);
  closeCutOffSteps(plan, context.language);
  const deadline = Date.now() + RUN_BUDGET_MS;
  let stopped: Omit<RunOutcome, "plan"> | null = null;
  while (!stopped && Date.now() < deadline) stopped = await takeStep(context, task, plan);
  const outcome: RunOutcome = { ...(stopped ?? { status: "planned" }), plan };
  // Nothing is saved over a cancelled job.
  return (await saveRun(task.id, outcome)) ? outcome : { status: "cancelled", plan };
}
