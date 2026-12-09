/**
 * Coordination state shared by every app instance (audit item 4.8, migration
 * 0066, docs/engineering/multi-instance.md). Not tenant data.
 */
import { index, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";

/** One lease per scheduled job: which instance may run it now, and the last slot run. */
export const schedulerJobLeases = pgTable("scheduler_job_leases", {
  jobName: text("job_name").primaryKey(),
  holder: text("holder").notNull(),
  leaseUntil: timestamp("lease_until", { withTimezone: true }).notNull(),
  lastSlot: timestamp("last_slot", { withTimezone: true }),
  acquiredAt: timestamp("acquired_at", { withTimezone: true }).defaultNow().notNull(),
  releasedAt: timestamp("released_at", { withTimezone: true }),
});

/** Fixed-window request counters shared by the rate limiters of every instance. */
export const rateLimitCounters = pgTable(
  "rate_limit_counters",
  {
    key: text("key").primaryKey(),
    hits: integer("hits").notNull(),
    resetAt: timestamp("reset_at", { withTimezone: true }).notNull(),
  },
  (table) => [index("rate_limit_counters_reset_at_idx").on(table.resetAt)]
);
