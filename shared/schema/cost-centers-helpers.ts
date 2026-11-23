// Extracted from ./cost-centers.ts
import { sql } from "drizzle-orm";
import {
  pgTable,
  serial,
  bigserial,
  integer,
  varchar,
  text,
  decimal,
  boolean,
  uuid,
  jsonb,
  timestamp,
  index,
  unique,
  uniqueIndex,
  foreignKey,
  check,
} from "drizzle-orm/pg-core";
import { companies } from "./common";
import { ledgerAccounts } from "./accounting";

export const costCenters = pgTable(
  "cost_centers",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    code: varchar("code", { length: 50 }).notNull(),
    name: text("name").notNull(),
    description: text("description"),
    parentId: integer("parent_id"),
    active: boolean("active").notNull().default(true),
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    // Table constraints (not indexes) so composite FKs can reference them in one push.
    companyCodeUnique: unique("cost_centers_company_code_unique").on(t.companyId, t.code),
    companyIdUnique: unique("cost_centers_company_id_unique").on(t.companyId, t.id),
    parentIdx: index("cost_centers_company_parent_idx").on(t.companyId, t.parentId),
    activeIdx: index("cost_centers_company_active_idx").on(t.companyId, t.active),
    parentCompanyFk: foreignKey({
      name: "cost_centers_company_parent_fk",
      columns: [t.companyId, t.parentId],
      foreignColumns: [t.companyId, t.id],
    }).onDelete("restrict"),
    codeNotBlank: check("cost_centers_code_nonblank", sql`length(btrim(${t.code})) > 0`),
    nameNotBlank: check("cost_centers_name_nonblank", sql`length(btrim(${t.name})) > 0`),
    notOwnParent: check("cost_centers_not_self_parent", sql`${t.parentId} IS NULL OR ${t.parentId} <> ${t.id}`),
  })
);

/** Phase 5: opt-in, per-company automatic expense rules. */
export const costCenterAutoRules = pgTable(
  "cost_center_auto_rules",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    companyId: integer("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    sourceKind: varchar("source_kind", { length: 24 }).notNull(),
    ledgerAccountId: integer("ledger_account_id").references(() => ledgerAccounts.id, { onDelete: "restrict" }),
    sourceModule: varchar("source_module", { length: 40 }),
    factoryTxType: varchar("factory_tx_type", { length: 40 }),
    costCenterId: integer("cost_center_id").notNull(),
    allocationPercent: decimal("allocation_percent", { precision: 7, scale: 4 }).notNull().default("100"),
    active: boolean("active").notNull().default(true),
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    companyCostCenterFk: foreignKey({
      name: "cost_center_auto_rules_center_company_fk",
      columns: [t.companyId, t.costCenterId],
      foreignColumns: [costCenters.companyId, costCenters.id],
    }).onDelete("restrict"),
    lookupIdx: index("cost_center_auto_rules_lookup_idx").on(t.companyId, t.sourceKind, t.ledgerAccountId, t.active),
    scopeCenterUnique: uniqueIndex("cost_center_auto_rules_scope_center_uidx").on(
      t.companyId,
      t.sourceKind,
      sql`coalesce(${t.ledgerAccountId}, 0)`,
      sql`coalesce(${t.sourceModule}, '')`,
      sql`coalesce(${t.factoryTxType}, '')`,
      t.costCenterId
    ),
    kindCheck: check(
      "cost_center_auto_rules_kind_ck",
      sql`(${t.sourceKind}='VOUCHER_ENTRY' AND ${t.ledgerAccountId} IS NOT NULL AND ${t.factoryTxType} IS NULL)
        OR (${t.sourceKind}='FACTORY_DAYBOOK' AND ${t.ledgerAccountId} IS NULL AND ${t.sourceModule} IS NULL
          AND ${t.factoryTxType} IN ('EXPENSE','OPERATING_EXPENSE','FACTORY_EXPENSE'))`
    ),
    percentCheck: check(
      "cost_center_auto_rules_percent_ck",
      sql`${t.allocationPercent} > 0 AND ${t.allocationPercent} <= 100`
    ),
  })
);

/** Phase 7: immutable historical allocation dry-runs, not financial postings. */
export const costCenterHistoricalBatches = pgTable(
  "cost_center_historical_batches",
  {
    id: uuid("id").primaryKey(),
    companyId: integer("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    createdBy: text("created_by").notNull(),
    sourceKind: varchar("source_kind", { length: 24 }).notNull(),
    requestSnapshot: jsonb("request_snapshot").notNull(),
    sourceSnapshot: jsonb("source_snapshot").notNull(),
    sourceHash: varchar("source_hash", { length: 64 }).notNull(),
    candidateCount: integer("candidate_count").notNull(),
    candidateNativeTotal: decimal("candidate_native_total", { precision: 20, scale: 6 }).notNull(),
    candidateUsdTotal: decimal("candidate_usd_total", { precision: 20, scale: 6 }).notNull(),
    status: varchar("status", { length: 16 }).notNull().default("PREVIEW"),
    appliedBy: text("applied_by"),
    appliedAt: timestamp("applied_at"),
    expiresAt: timestamp("expires_at")
      .notNull()
      .default(sql`(now() + interval '20 minutes')`),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    companyDateIdx: index("cost_center_historical_batches_company_date_idx").on(t.companyId, t.createdAt),
    companyStatusIdx: index("cost_center_historical_batches_company_status_idx").on(t.companyId, t.status, t.expiresAt),
    companyIdUnique: unique("cost_center_historical_batches_company_id_uidx").on(t.companyId, t.id),
    kindCheck: check(
      "cost_center_historical_batches_source_kind_ck",
      sql`${t.sourceKind} IN ('VOUCHER_ENTRY','FACTORY_DAYBOOK')`
    ),
    statusCheck: check("cost_center_historical_batches_status_ck", sql`${t.status} IN ('PREVIEW','APPLIED')`),
    countCheck: check("cost_center_historical_batches_count_ck", sql`${t.candidateCount} BETWEEN 1 AND 10000`),
    amountsCheck: check(
      "cost_center_historical_batches_amounts_ck",
      sql`${t.candidateNativeTotal} > 0 AND ${t.candidateUsdTotal} >= 0`
    ),
    appliedCheck: check(
      "cost_center_historical_batches_applied_ck",
      sql`(${t.status}='APPLIED' AND ${t.appliedAt} IS NOT NULL AND ${t.appliedBy} IS NOT NULL)
        OR (${t.status}='PREVIEW' AND ${t.appliedAt} IS NULL AND ${t.appliedBy} IS NULL)`
    ),
  })
);
