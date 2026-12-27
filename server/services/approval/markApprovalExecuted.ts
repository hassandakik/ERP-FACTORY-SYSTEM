import { db } from "../../db";
import { approvalRequests } from "@shared/schema";
import { eq } from "drizzle-orm";
import { logAudit } from "../../routes/helpers/_helpers";

interface MarkApprovalExecutedInput {
  id: number;
  userId: string;
  username: string;
  companyId: number;
  existing: { actionType: string };
}

export function markApprovalExecuted({ id, userId, username, companyId, existing }: MarkApprovalExecutedInput) {
  return db.transaction(async (tx) => {
    const [written] = await tx
      .update(approvalRequests)
      .set({ status: "executed", executedAt: new Date() })
      .where(eq(approvalRequests.id, id))
      .returning();
    await logAudit(
      {
        userId,
        username,
        companyId,
        action: "update",
        tableName: "approval_requests",
        recordId: id,
        recordIdentifier: `Executed: ${existing.actionType}`,
        changes: { status: { old: "approved", new: "executed" } },
      },
      tx
    );
    return written;
  });
}
