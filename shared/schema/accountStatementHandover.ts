import {
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
  unique,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { companies } from "./common";
import { ledgerAccounts } from "./accounting";
import { purchaseOrders } from "./containers";
import { customers, vouchers } from "./erp/vouchers";

/**
 * One reviewed statement handover per original ledger account. The original
 * account, vouchers and entries stay in their posting company; the destination
 * holds a same-date mirror of each original voucher (see migration 0053).
 */
export const accountStatementHandovers = pgTable(
  "account_statement_handovers",
  {
    id: serial("id").primaryKey(),
    sourceCompanyId: integer("source_company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    destinationCompanyId: integer("destination_company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    originalAccountId: integer("original_account_id")
      .notNull()
      .unique()
      .references(() => ledgerAccounts.id, { onDelete: "restrict" }),
    successorAccountId: integer("successor_account_id")
      .notNull()
      .unique()
      .references(() => ledgerAccounts.id, { onDelete: "restrict" }),
    originalCustomerId: integer("original_customer_id")
      .unique()
      .references(() => customers.id, { onDelete: "restrict" }),
    successorCustomerId: integer("successor_customer_id")
      .unique()
      .references(() => customers.id, { onDelete: "restrict" }),
    sourceClearingAccountId: integer("source_clearing_account_id")
      .notNull()
      .references(() => ledgerAccounts.id, { onDelete: "restrict" }),
    destinationClearingAccountId: integer("destination_clearing_account_id")
      .notNull()
      .references(() => ledgerAccounts.id, { onDelete: "restrict" }),
    reviewDigest: varchar("review_digest", { length: 64 }).notNull(),
    handoverDate: date("handover_date").notNull(),
    actorUserId: text("actor_user_id").notNull(),
    receipt: jsonb("receipt").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    sourceIdx: index("account_statement_handovers_source_idx").on(t.sourceCompanyId),
    destinationIdx: index("account_statement_handovers_destination_idx").on(t.destinationCompanyId),
  })
);

export const accountStatementHandoverVouchers = pgTable(
  "account_statement_handover_vouchers",
  {
    handoverId: integer("handover_id")
      .notNull()
      .references(() => accountStatementHandovers.id, { onDelete: "restrict" }),
    sourceCompanyId: integer("source_company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    destinationCompanyId: integer("destination_company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    role: text("role").notNull(),
    sourceVoucherId: integer("source_voucher_id").references(() => vouchers.id, { onDelete: "restrict" }),
    reversalVoucherId: integer("reversal_voucher_id")
      .notNull()
      .unique()
      .references(() => vouchers.id, { onDelete: "restrict" }),
    mirrorVoucherId: integer("mirror_voucher_id")
      .notNull()
      .unique()
      .references(() => vouchers.id, { onDelete: "restrict" }),
  },
  (t) => ({
    handoverSource: unique("account_statement_handover_vouchers_handover_id_source_voucher_id_key").on(
      t.handoverId,
      t.sourceVoucherId
    ),
    oneOpening: uniqueIndex("account_statement_handover_one_opening")
      .on(t.handoverId)
      .where(sql`role='opening'`),
    sourceIdx: index("account_statement_handover_vouchers_source_idx").on(t.sourceVoucherId),
  })
);

export const historicalPoFreightAdjustments = pgTable(
  "historical_po_freight_adjustments",
  {
    id: serial("id").primaryKey(),
    poId: integer("po_id")
      .notNull()
      .references(() => purchaseOrders.id, { onDelete: "restrict" }),
    poCompanyId: integer("po_company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    propertiesCompanyId: integer("properties_company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    handoverId: integer("handover_id")
      .notNull()
      .references(() => accountStatementHandovers.id, { onDelete: "restrict" }),
    sequence: integer("sequence").notNull(),
    freightBefore: numeric("freight_before", { precision: 15, scale: 2 }).notNull(),
    freightAfter: numeric("freight_after", { precision: 15, scale: 2 }).notNull(),
    childVoucherId: integer("child_voucher_id")
      .notNull()
      .unique()
      .references(() => vouchers.id, { onDelete: "restrict" }),
    propertiesVoucherId: integer("properties_voucher_id")
      .notNull()
      .unique()
      .references(() => vouchers.id, { onDelete: "restrict" }),
    postingDate: date("posting_date").notNull(),
    requestFingerprint: varchar("request_fingerprint", { length: 64 }).notNull().unique(),
    reason: text("reason").notNull(),
    documentEvidence: text("document_evidence").notNull(),
    actorUserId: text("actor_user_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({ poSequence: unique("historical_po_freight_adjustments_po_id_sequence_key").on(t.poId, t.sequence) })
);
