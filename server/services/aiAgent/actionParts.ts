/** What the AI worker's actions are built from. */
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { stockItems } from "@shared/schema";
import { db } from "../../db";
import { toMoney } from "../../lib/money";
import { AgentActionError, type ActionContext, type PreparedAction } from "./agentTypes";
import { formatServerMessage } from "@shared/i18n/serverMessages";

export const positiveId = z.number().int().positive();
export const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
export const positiveAmount = z
  .union([z.string(), z.number()])
  .refine((value) => toMoney(value).greaterThan(0), "Must be a number above zero");

/** An approval that shows costs is only prepared for, and shown to, users who may see them. */
export const ACTIONS_SHOWING_COSTS = new Set(["importPurchaseOrder", "adjustStock"]);

export function assertShowsCosts({ showCosts, language }: ActionContext): void {
  if (!showCosts) throw new AgentActionError(formatServerMessage("AI_WORKER_COSTS_HIDDEN", language));
}

export interface AgentAction {
  name: string;
  description: string;
  prepare: (params: Record<string, unknown>, context: ActionContext) => PreparedAction | Promise<PreparedAction>;
}

/** Checks the worker's parameters, then builds the action from them. */
export function defineAction<S extends z.ZodType>(
  actionName: string,
  description: string,
  schema: S,
  build: (params: z.infer<S>, context: ActionContext) => PreparedAction | Promise<PreparedAction>
): AgentAction {
  return { name: actionName, description, prepare: (params, context) => build(schema.parse(params), context) };
}

/** Live items of the company only. */
export function companyItems(companyId: number, match: ReturnType<typeof eq>) {
  return db
    .select({ id: stockItems.id, code: stockItems.code, name: stockItems.name, sellingPrice: stockItems.sellingPrice })
    .from(stockItems)
    .where(and(eq(stockItems.companyId, companyId), isNull(stockItems.deletedAt), match));
}
