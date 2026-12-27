/** Finds an AI Command Center task, only within the company it belongs to. */
import { and, eq } from "drizzle-orm";
import { aiAgentTasks } from "@shared/schema";
import { db } from "../../db";
import { HttpError } from "../../lib/httpError";

export async function assertTaskOwner(taskId: number, companyId: number) {
  const [task] = await db
    .select()
    .from(aiAgentTasks)
    .where(and(eq(aiAgentTasks.id, taskId), eq(aiAgentTasks.companyId, companyId)));
  if (!task) throw new HttpError(404, "Task not found");
  return task;
}
