import { and, asc, eq, isNotNull, lte } from "drizzle-orm";
import { splitVoucherPlans, type SplitVoucherPlan } from "@shared/schema";
import { db } from "../../../db";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { companyBusinessDate } from "../companyBusinessDate";
import { runInCompanyPostingScope } from "../scheduledPostingScope";
import { postDueSplitPeriods } from "./splitVoucherPlans";

async function runPlan(candidate: SplitVoucherPlan) {
  const today = await companyBusinessDate(candidate.companyId);
  await db.transaction(async (tx) => {
    const [plan] = await tx
      .select()
      .from(splitVoucherPlans)
      .where(and(eq(splitVoucherPlans.companyId, candidate.companyId), eq(splitVoucherPlans.id, candidate.id)))
      .for("update");
    if (!plan || plan.cancelled) return;
    let current = plan;
    while (current.nextRunDate && current.nextRunDate <= today) {
      current = await postDueSplitPeriods(tx, current, today);
    }
  });
}

async function runCandidate(candidate: SplitVoucherPlan) {
  await runInCompanyPostingScope(
    candidate.companyId,
    async () => {
      try {
        await runPlan(candidate);
      } catch (error) {
        const message = getErrorMessage(error);
        await db
          .update(splitVoucherPlans)
          .set({ lastError: message.slice(0, 2000) })
          .where(
            and(
              eq(splitVoucherPlans.id, candidate.id),
              eq(splitVoucherPlans.companyId, candidate.companyId),
              eq(splitVoucherPlans.cancelled, false)
            )
          );
        logger.error("Split voucher posting failed", { companyId: candidate.companyId, planId: candidate.id, error });
      }
    },
    "split-voucher-scheduler"
  );
}

export async function runDueSplitVoucherPlans() {
  const tomorrow = new Date();
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const candidates = await db
    .select()
    .from(splitVoucherPlans)
    .where(
      and(
        eq(splitVoucherPlans.cancelled, false),
        isNotNull(splitVoucherPlans.nextRunDate),
        lte(splitVoucherPlans.nextRunDate, tomorrow.toISOString().slice(0, 10))
      )
    )
    .orderBy(asc(splitVoucherPlans.nextRunDate));
  for (const candidate of candidates) await runCandidate(candidate);
}
