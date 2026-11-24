// Extracted from ./recurringJournalService.ts to keep that module under the source-size cap.
/** Recurring journal scheduled posting, with original tenant and transaction boundaries. */
import { and, asc, eq, lte } from "drizzle-orm";
import { recurringJournals, type RecurringJournal } from "@shared/schema";
import { db } from "../../db";
import { logger } from "../../lib/logger";
import { isClosedPeriodError } from "../../lib/closedPeriodError";
import { runInCompanyPostingScope, type ScheduledPostingSkip } from "./scheduledPostingScope";
import {
  runRecurringJournalInScopeStep1,
  periodClosedSkip,
  type RecurringJournalRunResult,
} from "./runRecurringJournalInScopeStep1";
export type { RecurringJournalRunResult } from "./runRecurringJournalInScopeStep1";

/**
 * Posts one recurrence. It runs in the template company's tenant database
 * scope (wave 18 A): the closed-period guard and the opening lock apply. A
 * scheduled date in a closed period is skipped (PERIOD_CLOSED, recorded in
 * lastError, the recurrence not advanced) and never forced; Pause/Resume moves
 * it to the next open month end.
 */
export function runRecurringJournal(recurring: RecurringJournal): Promise<RecurringJournalRunResult> {
  return runInCompanyPostingScope(recurring.companyId, () => runRecurringJournalInScope(recurring));
}

async function runRecurringJournalInScope(recurring: RecurringJournal): Promise<RecurringJournalRunResult> {
  const scheduledFor = recurring.nextRunDate;

  try {
    return await runRecurringJournalInScopeStep1(recurring, scheduledFor);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    const closed = isClosedPeriodError(error);
    await db
      .update(recurringJournals)
      .set({
        lastAttemptAt: new Date(),
        lastError: (closed ? `PERIOD_CLOSED: ${message}` : message).slice(0, 2000),
        updatedAt: new Date(),
      })
      .where(eq(recurringJournals.id, recurring.id))
      .catch(() => undefined);
    // The database guard is the backstop: a closed-period rejection is a skip, not a failure.
    if (closed) {
      return {
        posted: false,
        replayed: false,
        voucherId: null,
        scheduledFor,
        skipped: periodClosedSkip(recurring, null),
      };
    }
    throw error;
  }
}

export interface RecurringJournalSchedulerResult {
  candidates: number;
  posted: number;
  failed: number;
  skipped: ScheduledPostingSkip[];
}

/**
 * The hourly pass. Candidates are read across companies (the scheduler's
 * maintenance scope); each recurrence posts in its own company's tenant scope.
 */
export async function runDueRecurringJournals(): Promise<RecurringJournalSchedulerResult> {
  // This is only a broad prefilter. Each row is re-checked against its own
  // timezone before posting, so month-end boundaries remain correct worldwide.
  const tomorrow = new Date();
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const tomorrowUtc = tomorrow.toISOString().slice(0, 10);
  const candidates = await db
    .select()
    .from(recurringJournals)
    .where(and(eq(recurringJournals.active, true), lte(recurringJournals.nextRunDate, tomorrowUtc)))
    .orderBy(asc(recurringJournals.nextRunDate), asc(recurringJournals.id));

  let posted = 0;
  let failed = 0;
  const skipped: ScheduledPostingSkip[] = [];

  for (const recurring of candidates) {
    try {
      const result = await runRecurringJournal(recurring);
      if (result.posted) posted += 1;
      if (result.skipped) skipped.push(result.skipped);
    } catch (error: unknown) {
      failed += 1;
      logger.error("Recurring journal run failed", {
        module: "accounting",
        action: "runDueRecurringJournals",
        recurringJournalId: recurring.id,
        companyId: recurring.companyId,
        nextRunDate: recurring.nextRunDate,
        error,
      });
    }
  }

  if (candidates.length > 0) {
    logger.info("Recurring journal scheduler pass complete", {
      module: "accounting",
      action: "runDueRecurringJournals",
      candidates: candidates.length,
      posted,
      failed,
      skipped,
    });
  }
  return { candidates: candidates.length, posted, failed, skipped };
}
