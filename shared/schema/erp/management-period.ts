import { pgTable, text, integer, date, jsonb, timestamp, primaryKey, unique } from "drizzle-orm/pg-core";
import { companies } from "../common";
import { vouchers } from "./vouchers";

/** Append-only management lock history (migration 0076). The latest revision
 * per company is the live lock; earlier revisions are kept as evidence. */
export const erpManagementPeriodEvents = pgTable(
  "erp_management_period_events",
  {
    companyId: integer("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    revision: integer("revision").notNull(),
    lockedThrough: date("locked_through"),
    baseline: jsonb("baseline"),
    snapshotHash: text("snapshot_hash"),
    actorId: text("actor_id").notNull(),
    reason: text("reason").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.companyId, t.revision] }),
  })
);
export type ErpManagementPeriodEvent = typeof erpManagementPeriodEvents.$inferSelect;

/** Append-only evidence of each dated correction to a locked source document
 * (migration 0077): the original voucher, the correction voucher and the reviewed payload. */
export const erpManagementSourceRevisions = pgTable(
  "erp_management_source_revisions",
  {
    companyId: integer("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    sourceKind: text("source_kind").notNull(),
    sourceId: integer("source_id").notNull(),
    revision: integer("revision").notNull(),
    originalVoucherId: integer("original_voucher_id")
      .notNull()
      .references(() => vouchers.id, { onDelete: "restrict" }),
    // Nullable since 0078: a reviewed source revision may record evidence without a voucher.
    correctionVoucherId: integer("correction_voucher_id").references(() => vouchers.id, { onDelete: "restrict" }),
    postingDate: date("posting_date").notNull(),
    payload: jsonb("payload").notNull(),
    actorId: text("actor_id").notNull(),
    reason: text("reason").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.companyId, t.sourceKind, t.sourceId, t.revision] }),
    correctionVoucherUnique: unique().on(t.correctionVoucherId),
  })
);
export type ErpManagementSourceRevision = typeof erpManagementSourceRevisions.$inferSelect;
