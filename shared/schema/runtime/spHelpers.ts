// Extracted from ./sp.ts
import {
  pgTable,
  bigserial,
  text,
  timestamp,
  integer,
  varchar,
  jsonb,
  index,
  boolean,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const spMigrationCutovers = pgTable(
  "sp_migration_cutovers",
  {
    id: bigserial({ mode: "number" }).primaryKey().notNull(),
    sourceCompanyId: integer("source_company_id").notNull(),
    targetCompanyId: integer("target_company_id").notNull(),
    status: varchar({ length: 24 }).notNull(),
    preparedBy: varchar("prepared_by", { length: 255 }),
    activatedBy: varchar("activated_by", { length: 255 }),
    rolledBackBy: varchar("rolled_back_by", { length: 255 }),
    sourceCompanyName: text("source_company_name").notNull(),
    targetCompanyName: text("target_company_name").notNull(),
    readinessSnapshot: jsonb("readiness_snapshot"),
    finalReadinessSnapshot: jsonb("final_readiness_snapshot"),
    deltaSummary: jsonb("delta_summary"),
    roleSummary: jsonb("role_summary"),
    preparedAt: timestamp("prepared_at", { withTimezone: true }).defaultNow().notNull(),
    activatedAt: timestamp("activated_at", { withTimezone: true }),
    rollbackDeadline: timestamp("rollback_deadline", { withTimezone: true }),
    rolledBackAt: timestamp("rolled_back_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    failureMessage: text("failure_message"),
    notes: text(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
    targetWriteHold: boolean("target_write_hold").default(false).notNull(),
    verificationSnapshot: jsonb("verification_snapshot"),
    recoverySummary: jsonb("recovery_summary"),
    rollbackWindowHours: integer("rollback_window_hours").default(72).notNull(),
    finalizeStartedAt: timestamp("finalize_started_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("sp_migration_cutovers_one_live_pair")
      .using("btree", table.sourceCompanyId, table.targetCompanyId)
      .where(sql`status IN ('prepared', 'active')`),
    uniqueIndex("sp_migration_cutovers_one_live_source")
      .using("btree", table.sourceCompanyId)
      .where(sql`status IN ('prepared', 'active')`),
    uniqueIndex("sp_migration_cutovers_one_live_target")
      .using("btree", table.targetCompanyId)
      .where(sql`status IN ('prepared', 'active')`),
    index("sp_migration_cutovers_source_status_idx").using("btree", table.sourceCompanyId, table.status),
    index("sp_migration_cutovers_target_status_idx").using("btree", table.targetCompanyId, table.status),
  ]
);
