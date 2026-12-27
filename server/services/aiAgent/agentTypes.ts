/** Shapes shared by the AI worker: its saved plan, its steps and what it may do. */
import type { ApplicationLanguage } from "@shared/applicationLanguageContract";
import type { z } from "zod";
import type { ErpRequest } from "./erpRequest";
import type { purchaseAttachmentSchema } from "./purchaseAttachment";

export type StepStatus = "pending" | "running" | "completed" | "failed" | "waiting_approval" | "skipped";

/** Steps that are talk rather than work: the worker's answer and the user's follow-up. */
export const AGENT_REPLY = "agentReply";
export const USER_REPLY = "userReply";

export interface PlanStep {
  id: string;
  name: string;
  tool: string;
  params: Record<string, unknown>;
  requiresApproval: boolean;
  status: StepStatus;
  result?: unknown;
  error?: string;
  approvalId?: number;
  startedAt?: string;
  completedAt?: string;
}

export type PurchaseAttachment = z.infer<typeof purchaseAttachmentSchema>;

export interface TaskPlan {
  taskType: string;
  description: string;
  steps: PlanStep[];
  attachment?: PurchaseAttachment;
}

export interface ActionContext {
  companyId: number;
  /** The user's language, for what the approval says. */
  language: ApplicationLanguage;
  showCosts: boolean;
  attachment?: PurchaseAttachment;
}

/** A checked action: exactly what will be sent and, when it must wait, what the user is asked to approve. */
export interface PreparedAction {
  request: ErpRequest;
  approval?: { label: string; preview: Record<string, unknown> };
}

/** A mistake in what the worker asked for; it is told, and may correct itself. */
export class AgentActionError extends Error {}
