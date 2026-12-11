// Extracted from ./unifiedAccounting.ts
/** Unified accounting tables that use no void-consistency check and reference no table declared in ./unifiedAccounting.ts. */
import { sql } from "drizzle-orm";
import {
  pgTable,
  bigserial,
  bigint,
  integer,
  varchar,
  text,
  numeric,
  boolean,
  date,
  timestamp,
  index,
  unique,
  uniqueIndex,
  check,
} from "drizzle-orm/pg-core";
import { companies } from "./common";
import { createdAt } from "./unifiedAccountingHelpers";

/** Phase 4 cash/bank statements — server/services/accounting/ensureCashBankReconciliationSchema.ts */
export const accountingCashBankStatements = pgTable(
  "accounting_cash_bank_statements",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    companyId: integer("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    accountKind: varchar("account_kind", { length: 10 }).notNull(),
    accountId: integer("account_id").notNull(),
    currency: varchar("currency", { length: 10 }).notNull(),
    periodStart: date("period_start").notNull(),
    periodEnd: date("period_end").notNull(),
    openingBalance: numeric("opening_balance", { precision: 20, scale: 6 }).notNull(),
    closingBalance: numeric("closing_balance", { precision: 20, scale: 6 }).notNull(),
    fileHash: varchar("file_hash", { length: 64 }).notNull(),
    fileName: varchar("file_name", { length: 255 }).notNull(),
    importedBy: text("imported_by").notNull(),
    importedAt: createdAt("imported_at"),
  },
  (t) => ({
    kindCheck: check("accounting_cash_bank_statements_account_kind_check", sql`${t.accountKind} IN ('bank','ledger')`),
    accountCheck: check("accounting_cash_bank_statements_account_id_check", sql`${t.accountId} > 0`),
    validPeriod: check("cash_bank_statement_valid_period", sql`${t.periodStart} <= ${t.periodEnd}`),
    fileUnique: unique("cash_bank_statement_file_unique").on(t.companyId, t.accountKind, t.accountId, t.fileHash),
    accountIdx: index("accounting_cash_bank_statements_account_idx").on(
      t.companyId,
      t.accountKind,
      t.accountId,
      t.periodEnd.desc().nullsFirst()
    ),
  })
);

export const accountingCashBankStatementLines = pgTable(
  "accounting_cash_bank_statement_lines",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    companyId: integer("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    statementId: bigint("statement_id", { mode: "number" })
      .notNull()
      .references(() => accountingCashBankStatements.id, { onDelete: "restrict" }),
    rowNumber: integer("row_number").notNull(),
    transactionDate: date("transaction_date").notNull(),
    amount: numeric("amount", { precision: 20, scale: 6 }).notNull(),
    reference: text("reference"),
    description: text("description"),
    runningBalance: numeric("running_balance", { precision: 20, scale: 6 }),
    reviewCategory: varchar("review_category", { length: 32 }),
    reviewNote: text("review_note"),
    reviewedBy: text("reviewed_by"),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  },
  (t) => ({
    rowCheck: check("accounting_cash_bank_statement_lines_row_number_check", sql`${t.rowNumber} > 0`),
    amountCheck: check("accounting_cash_bank_statement_lines_amount_check", sql`${t.amount} <> 0`),
    reviewCategoryCheck: check(
      "cash_bank_line_review_category_check",
      sql`${t.reviewCategory} IS NULL OR ${t.reviewCategory} IN ('bank_fee','transfer','unidentified_receipt','unidentified_payment','other')`
    ),
    lineUnique: unique("cash_bank_statement_line_unique").on(t.statementId, t.rowNumber),
    statementIdx: index("accounting_cash_bank_statement_lines_statement_idx").on(
      t.companyId,
      t.statementId,
      t.transactionDate
    ),
  })
);

export const accountingFiscalReviewPolicy = pgTable("accounting_fiscal_review_policy", {
  companyId: integer("company_id")
    .primaryKey()
    .references(() => companies.id, { onDelete: "restrict" }),
  enforceReviewedClose: boolean("enforce_reviewed_close").notNull().default(false),
  updatedBy: text("updated_by").notNull(),
  updatedAt: createdAt("updated_at"),
  reason: text("reason").notNull(),
});

/** Phase 15 rollout governance — server/services/accounting/ensureUnifiedAccountingRolloutSchema.ts */
export const accountingUnifiedReleaseReviews = pgTable(
  "accounting_unified_release_reviews",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    companyId: integer("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    releaseSha: varchar("release_sha", { length: 64 }).notNull(),
    reviewKind: varchar("review_kind", { length: 16 }).notNull(),
    evidenceReference: varchar("evidence_reference", { length: 500 }).notNull(),
    reviewerId: text("reviewer_id").notNull(),
    reviewerName: text("reviewer_name").notNull(),
    notes: text("notes").notNull(),
    reviewedAt: createdAt("reviewed_at"),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    revokedBy: text("revoked_by"),
    revokeReason: text("revoke_reason"),
  },
  (t) => ({
    shaCheck: check("accounting_unified_release_reviews_release_sha_check", sql`${t.releaseSha} ~ '^[0-9a-f]{40,64}$'`),
    kindCheck: check(
      "accounting_unified_release_reviews_review_kind_check",
      sql`${t.reviewKind} IN ('TECHNICAL','SECURITY','FINANCE')`
    ),
    notesCheck: check(
      "accounting_unified_release_reviews_notes_check",
      sql`length(trim(${t.notes})) BETWEEN 10 AND 2000`
    ),
    revocation: check(
      "unified_release_review_revocation_consistent",
      sql`(revoked_at IS NULL AND revoked_by IS NULL AND revoke_reason IS NULL) OR (revoked_at IS NOT NULL AND revoked_by IS NOT NULL AND length(trim(revoke_reason)) BETWEEN 10 AND 1000)`
    ),
    liveUnique: uniqueIndex("unified_release_reviews_unique_live")
      .on(t.companyId, t.releaseSha, t.reviewKind)
      .where(sql`revoked_at IS NULL`),
    companyIdx: index("unified_release_reviews_company_idx").on(t.companyId, t.reviewedAt.desc().nullsFirst()),
  })
);

export const accountingUnifiedRolloutPolicy = pgTable(
  "accounting_unified_rollout_policy",
  {
    companyId: integer("company_id")
      .primaryKey()
      .references(() => companies.id, { onDelete: "restrict" }),
    releaseMode: varchar("release_mode", { length: 24 }).notNull().default("READ_ONLY"),
    releaseSha: varchar("release_sha", { length: 64 }),
    approvedBy: text("approved_by").notNull(),
    approvedAt: createdAt("approved_at"),
    reason: text("reason").notNull(),
  },
  (t) => ({
    modeCheck: check(
      "accounting_unified_rollout_policy_release_mode_check",
      sql`${t.releaseMode} IN ('READ_ONLY','METADATA_PILOT')`
    ),
    reasonCheck: check(
      "accounting_unified_rollout_policy_reason_check",
      sql`length(trim(${t.reason})) BETWEEN 10 AND 1000`
    ),
    shaRequired: check(
      "unified_rollout_release_sha_required",
      sql`${t.releaseMode} = 'READ_ONLY' OR (${t.releaseSha} IS NOT NULL AND ${t.releaseSha} ~ '^[0-9a-f]{40,64}$')`
    ),
  })
);
