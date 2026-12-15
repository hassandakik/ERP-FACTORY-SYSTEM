// Extracted from ./intercompanyTrading.ts
import { pgTable, bigserial, serial, integer, varchar, text, timestamp, date, decimal, index, unique } from "drizzle-orm/pg-core";
import { ledgerAccounts } from "./accounting";
import { companies, locations } from "./common";
import { users } from "./users";
import { vouchers } from "./erp/vouchers";
import { intercompanyRelationshipPolicies, intercompanyTrades } from "./intercompanyRelationshipPolicies";

/** Phase 5 single, append-only destination receipt without a duplicate container. */
export const intercompanyDestinationReceipts = pgTable(
  "intercompany_destination_receipts",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    tradeId: integer("trade_id")
      .notNull()
      .references(() => intercompanyTrades.id, { onDelete: "restrict" }),
    relationshipId: integer("relationship_id")
      .notNull()
      .references(() => intercompanyRelationshipPolicies.id, { onDelete: "restrict" }),
    destinationCompanyId: integer("destination_company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    locationId: integer("location_id")
      .notNull()
      .references(() => locations.id, { onDelete: "restrict" }),
    inventoryAccountId: integer("inventory_account_id")
      .notNull()
      .references(() => ledgerAccounts.id, { onDelete: "restrict" }),
    gitAccountId: integer("git_account_id")
      .notNull()
      .references(() => ledgerAccounts.id, { onDelete: "restrict" }),
    accountingBasis: text("accounting_basis").notNull().default("git"),
    receiptVoucherId: integer("receipt_voucher_id")
      .unique("ic_receipt_posting_voucher_uq")
      .references(() => vouchers.id, { onDelete: "restrict" }),
    requestKey: varchar("request_key", { length: 128 }).notNull().unique(),
    requestFingerprint: varchar("request_fingerprint", { length: 64 }).notNull(),
    postingDate: date("posting_date").notNull(),
    landedCost: decimal("landed_cost", { precision: 20, scale: 2 }).notNull(),
    localChargeTotal: decimal("local_charge_total", { precision: 20, scale: 2 }).notNull().default("0"),
    localChargeVoucherId: integer("local_charge_voucher_id").unique("ic_receipt_local_charge_voucher_uq").references(() => vouchers.id, { onDelete: "restrict" }),
    arrivalEvidence: text("arrival_evidence").notNull(),
    reason: text("reason").notNull(),
    actorUserId: varchar("actor_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    companyIdx: index("ic_destination_receipts_company_idx").on(t.destinationCompanyId, t.postingDate),
    tradeIdx: index("ic_destination_receipts_trade_idx").on(t.tradeId, t.id),
  })
);

export const intercompanyTradeCancellations = pgTable("intercompany_trade_cancellations", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  tradeId: integer("trade_id")
    .notNull()
    .unique()
    .references(() => intercompanyTrades.id, { onDelete: "restrict" }),
  relationshipId: integer("relationship_id")
    .notNull()
    .references(() => intercompanyRelationshipPolicies.id, { onDelete: "restrict" }),
  sourceCompanyId: integer("source_company_id")
    .notNull()
    .references(() => companies.id, { onDelete: "restrict" }),
  destinationCompanyId: integer("destination_company_id")
    .notNull()
    .references(() => companies.id, { onDelete: "restrict" }),
  requestKey: varchar("request_key", { length: 128 }).notNull().unique(),
  requestFingerprint: varchar("request_fingerprint", { length: 64 }).notNull(),
  expectedVersion: integer("expected_version").notNull(),
  postingDate: date("posting_date").notNull(),
  landedCost: decimal("landed_cost", { precision: 20, scale: 2 }).notNull(),
  sourceSaleReversalVoucherId: integer("source_sale_reversal_voucher_id")
    .notNull()
    .unique("ic_cancel_src_sale_voucher_uq")
    .references(() => vouchers.id, { onDelete: "restrict" }),
  sourceCostReversalVoucherId: integer("source_cost_reversal_voucher_id")
    .notNull()
    .unique("ic_cancel_src_cost_voucher_uq")
    .references(() => vouchers.id, { onDelete: "restrict" }),
  destinationGitReversalVoucherId: integer("destination_git_reversal_voucher_id")
    .notNull()
    .unique("ic_cancel_dst_git_voucher_uq")
    .references(() => vouchers.id, { onDelete: "restrict" }),
  reason: text("reason").notNull(),
  cancellationEvidence: text("cancellation_evidence").notNull(),
  releasedCredit: decimal("released_credit", { precision: 20, scale: 2 }).notNull().default("0"),
  actorUserId: varchar("actor_user_id")
    .notNull()
    .references(() => users.id, { onDelete: "restrict" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** One Payment voucher per linked receipt local charge. Recorded before the
 * receipt, position 0 is the receipt's local_charge_voucher_id. Insert-only;
 * migration 0061 owns its guard trigger. */
export const intercompanyReceiptLocalChargeVouchers = pgTable("intercompany_receipt_local_charge_vouchers", {
  id: serial("id").primaryKey(),
  tradeId: integer("trade_id").notNull().references(() => intercompanyTrades.id, { onDelete: "restrict" }),
  destinationCompanyId: integer("destination_company_id").notNull(),
  receiptGeneration: text("receipt_generation").notNull().default(""),
  position: integer("position").notNull(),
  kind: text("kind").notNull(),
  amount: decimal("amount", { precision: 20, scale: 2 }).notNull(),
  voucherId: integer("voucher_id").notNull().unique("ic_receipt_local_charge_voucher_one").references(() => vouchers.id, { onDelete: "restrict" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  positionOne: unique("ic_receipt_local_charge_position_one").on(t.tradeId, t.receiptGeneration, t.position),
}));
