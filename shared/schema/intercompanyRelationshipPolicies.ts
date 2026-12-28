// Extracted from ./intercompanyTrading.ts to keep that module under the source-size cap.
import { sql } from "drizzle-orm";
import {
  bigint,
  bigserial,
  boolean,
  check,
  date,
  decimal,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";
import { companies } from "./common";
import { containers, poLineItems, purchaseOrders } from "./containers";
import { users } from "./users";
import { vouchers } from "./erp/vouchers";
import { intercompanyRelationshipPolicies } from "./intercompanyRelationshipPoliciesHelpers";
export {
  intercompanyRelationshipPolicies,
  intercompanyPermissionGrants,
} from "./intercompanyRelationshipPoliciesHelpers";

export const intercompanyTrades = pgTable(
  "intercompany_trades",
  {
    id: serial("id").primaryKey(),
    relationshipId: integer("relationship_id")
      .notNull()
      .references(() => intercompanyRelationshipPolicies.id, { onDelete: "restrict" }),
    physicalContainerId: integer("physical_container_id")
      .notNull()
      .references(() => containers.id, { onDelete: "restrict" }),
    sourceCompanyId: integer("source_company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    destinationCompanyId: integer("destination_company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    originalSupplierPoId: integer("original_supplier_po_id").references(() => purchaseOrders.id, {
      onDelete: "restrict",
    }),
    destinationPoId: integer("destination_po_id").references(() => purchaseOrders.id, { onDelete: "restrict" }),
    state: varchar("state", { length: 20 }).notNull().default("pending"),
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    canceledAt: timestamp("canceled_at", { withTimezone: true }),
  },
  (t) => ({
    activeContainerUnique: uniqueIndex("intercompany_trade_one_active_container")
      .on(t.physicalContainerId)
      .where(sql.raw("state = 'active'")),
    activeDestinationPoUnique: uniqueIndex("intercompany_trade_active_dest_po_unique")
      .on(t.destinationPoId)
      .where(sql.raw("state = 'active' AND destination_po_id IS NOT NULL")),
    relationshipIdx: index("intercompany_trade_relationship_idx").on(t.relationshipId),
    sourcePoIdx: index("intercompany_trade_source_po_idx").on(t.originalSupplierPoId),
  })
);

export const intercompanyImportBatches = pgTable(
  "intercompany_import_batches",
  {
    id: serial("id").primaryKey(),
    sourceCompanyId: integer("source_company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    fileName: text("file_name").notNull(),
    originKind: text("origin_kind").notNull().default("excel"),
    fileSha256: varchar("file_sha256", { length: 64 }).notNull(),
    requestFingerprint: varchar("request_fingerprint", { length: 64 }).notNull(),
    state: varchar("state", { length: 20 }).notNull().default("pending"),
    createdBy: varchar("created_by").references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
  },
  (t) => ({
    uniqueSourceFile: uniqueIndex("intercompany_import_source_file_unique").on(t.sourceCompanyId, t.fileSha256),
    originCheck: check("ic_import_origin_kind_check", sql`${t.originKind} in (\'excel\', \'historical-po\')`),
  })
);

export const intercompanyImportBatchContainers = pgTable(
  "intercompany_import_batch_containers",
  {
    id: serial("id").primaryKey(),
    batchId: integer("batch_id")
      .notNull()
      .references(() => intercompanyImportBatches.id, { onDelete: "restrict" }),
    containerNumber: varchar("container_number", { length: 100 }).notNull(),
    destinationCompanyId: integer("destination_company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    physicalContainerId: integer("physical_container_id").references(() => containers.id, { onDelete: "restrict" }),
    tradeId: integer("trade_id").references(() => intercompanyTrades.id, { onDelete: "restrict" }),
    chargesConfirmed: boolean("charges_confirmed").notNull().default(false),
    chargeEvidenceReference: text("charge_evidence_reference"),
    confirmedLandedCost: decimal("confirmed_landed_cost", { precision: 20, scale: 2 }),

    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    uniqueBatchContainer: uniqueIndex("intercompany_import_batch_container_unique").on(t.batchId, t.containerNumber),
  })
);

export const intercompanyAuditEvents = pgTable(
  "intercompany_audit_events",
  {
    id: serial("id").primaryKey(),
    eventKey: varchar("event_key", { length: 160 }).notNull().unique(),
    relationshipId: integer("relationship_id").references(() => intercompanyRelationshipPolicies.id, {
      onDelete: "restrict",
    }),
    sourceCompanyId: integer("source_company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    actorUserId: varchar("actor_user_id").references(() => users.id, { onDelete: "restrict" }),
    eventType: varchar("event_type", { length: 100 }).notNull(),
    sourceReference: text("source_reference"),
    payload: jsonb("payload").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    relationshipIdx: index("intercompany_audit_relationship_idx").on(t.relationshipId, t.createdAt),
  })
);

export const intercompanyReconciliationRuns = pgTable(
  "intercompany_reconciliation_runs",
  {
    id: serial("id").primaryKey(),
    relationshipId: integer("relationship_id").references(() => intercompanyRelationshipPolicies.id, {
      onDelete: "restrict",
    }),
    runKind: varchar("run_kind", { length: 32 }).notNull(),
    state: varchar("state", { length: 20 }).notNull().default("pending"),
    auditOnly: boolean("audit_only").notNull().default(true),
    cutoffDate: date("cutoff_date").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    error: text("error"),
  },
  (t) => ({
    relationshipRunIdx: index("intercompany_run_relationship_idx").on(t.relationshipId, t.startedAt),
  })
);

export const intercompanyReconciliationFindings = pgTable(
  "intercompany_reconciliation_findings",
  {
    id: serial("id").primaryKey(),
    runId: integer("run_id")
      .notNull()
      .references(() => intercompanyReconciliationRuns.id, { onDelete: "restrict" }),
    relationshipId: integer("relationship_id")
      .notNull()
      .references(() => intercompanyRelationshipPolicies.id, { onDelete: "restrict" }),
    findingFingerprint: varchar("finding_fingerprint", { length: 64 }).notNull(),
    evidenceFingerprint: varchar("evidence_fingerprint", { length: 64 }),
    status: varchar("status", { length: 24 }).notNull().default("investigate"),
    verified: boolean("verified").notNull().default(false),
    differenceBaseAmount: decimal("difference_base_amount", { precision: 20, scale: 2 }).notNull().default("0"),
    originalTransactionDate: date("original_transaction_date"),
    evidence: jsonb("evidence").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    uniqueRunFinding: uniqueIndex("intercompany_run_finding_unique").on(t.runId, t.findingFingerprint),
    relationshipStatusIdx: index("intercompany_finding_relationship_status_idx").on(t.relationshipId, t.status),
  })
);

export const intercompanyRepairRequests = pgTable(
  "intercompany_repair_requests",
  {
    id: serial("id").primaryKey(),
    findingId: integer("finding_id")
      .notNull()
      .references(() => intercompanyReconciliationFindings.id, { onDelete: "restrict" }),
    relationshipId: integer("relationship_id")
      .notNull()
      .references(() => intercompanyRelationshipPolicies.id, { onDelete: "restrict" }),
    requestKey: varchar("request_key", { length: 160 }).notNull().unique(),
    evidenceFingerprint: varchar("evidence_fingerprint", { length: 64 }).notNull(),
    absoluteBaseAmount: decimal("absolute_base_amount", { precision: 20, scale: 2 }).notNull(),
    state: varchar("state", { length: 24 }).notNull().default("held"),
    originalTransactionDate: date("original_transaction_date").notNull(),
    proposedPostingDate: date("proposed_posting_date"),
    approvedBy: varchar("approved_by").references(() => users.id, { onDelete: "restrict" }),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    postedVoucherId: integer("posted_voucher_id").references(() => vouchers.id, { onDelete: "restrict" }),
    postedAt: timestamp("posted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    relationshipStateIdx: index("intercompany_repair_relationship_state_idx").on(t.relationshipId, t.state),
  })
);

/** Exact source/destination row correspondence; never pair lines by name or approximate cost. */
export const intercompanyTradeLineLinks = pgTable(
  "intercompany_trade_line_links",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    tradeId: integer("trade_id")
      .notNull()
      .references(() => intercompanyTrades.id, { onDelete: "restrict" }),
    sourceLineId: integer("source_line_id")
      .notNull()
      .unique()
      .references(() => poLineItems.id, { onDelete: "restrict" }),
    destinationLineId: integer("destination_line_id")
      .notNull()
      .unique()
      .references(() => poLineItems.id, { onDelete: "restrict" }),
    originalExcelRow: integer("original_excel_row"),
    originalPoLineId: integer("original_po_line_id"),
    addedRevisionId: bigint("added_revision_id", { mode: "number" }).references(() => intercompanyTradeRevisions.id, {
      onDelete: "restrict",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    tradeIdx: index("ic_trade_line_trade_idx").on(t.tradeId),
    uniqueRow: uniqueIndex("ic_trade_line_excel_row_unique").on(t.tradeId, t.originalExcelRow),
    originCheck: check(
      "ic_trade_line_origin_check",
      sql`num_nonnulls(${t.originalExcelRow}, ${t.originalPoLineId}, ${t.addedRevisionId}) = 1`
    ),
    addedRevisionUnique: uniqueIndex("ic_trade_line_added_revision_unique").on(t.addedRevisionId),
    historicalLineCheck: check(
      "ic_trade_line_original_po_check",
      sql`${t.originalPoLineId} is null or ${t.originalPoLineId} = ${t.destinationLineId}`
    ),
  })
);

export const intercompanyTradeRevisions = pgTable(
  "intercompany_trade_revisions",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    tradeId: integer("trade_id")
      .notNull()
      .references(() => intercompanyTrades.id, { onDelete: "restrict" }),
    revisionNumber: integer("revision_number").notNull(),
    kind: varchar("kind", { length: 40 }).notNull(),
    requestKey: varchar("request_key", { length: 160 }).notNull().unique(),
    actorUserId: varchar("actor_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    initiatingCompanyId: integer("initiating_company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    state: varchar("state", { length: 20 }).notNull().default("posting"),
    amountBefore: decimal("amount_before", { precision: 20, scale: 2 }).notNull(),
    amountAfter: decimal("amount_after", { precision: 20, scale: 2 }).notNull(),
    postingDate: date("posting_date").notNull(),
    reason: text("reason").notNull(),
    evidence: jsonb("evidence").notNull().default({}),
    postedVoucherIds: integer("posted_voucher_ids").array().notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (t) => ({
    tradeIdx: index("ic_trade_revision_trade_idx").on(t.tradeId, t.createdAt),
    uniqueRevision: uniqueIndex("ic_trade_revision_number_unique").on(t.tradeId, t.revisionNumber),
  })
);
