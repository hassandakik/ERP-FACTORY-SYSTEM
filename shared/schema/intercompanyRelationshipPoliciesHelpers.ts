// Extracted from ./intercompanyRelationshipPolicies.ts
import { sql } from "drizzle-orm";
import {
  boolean,
  decimal,
  index,
  integer,
  pgTable,
  serial,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";
import { ledgerAccounts } from "./accounting";
import { companies } from "./common";
import { users } from "./users";
import { companyScopedSuppliers } from "./supplierCompanyScope";

export const intercompanyRelationshipPolicies = pgTable(
  "intercompany_relationship_policies",
  {
    id: serial("id").primaryKey(),
    sourceCompanyId: integer("source_company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    destinationCompanyId: integer("destination_company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    relationshipType: varchar("relationship_type", { length: 40 }).notNull(),
    sourceReceivableAccountId: integer("source_receivable_account_id").references(() => ledgerAccounts.id, {
      onDelete: "restrict",
    }),
    destinationPayableAccountId: integer("destination_payable_account_id").references(() => ledgerAccounts.id, {
      onDelete: "restrict",
    }),
    destinationSupplierId: integer("destination_supplier_id").references(() => companyScopedSuppliers.id, {
      onDelete: "restrict",
    }),
    sourcePurchaseAccountId: integer("source_purchase_account_id").references(() => ledgerAccounts.id, {
      onDelete: "restrict",
    }),
    sourceSalesAccountId: integer("source_sales_account_id").references(() => ledgerAccounts.id, {
      onDelete: "restrict",
    }),
    sourceCostAccountId: integer("source_cost_account_id").references(() => ledgerAccounts.id, {
      onDelete: "restrict",
    }),
    sourceChargeAccrualAccountId: integer("source_charge_accrual_account_id").references(() => ledgerAccounts.id, {
      onDelete: "restrict",
    }),
    destinationGitAccountId: integer("destination_git_account_id").references(() => ledgerAccounts.id, {
      onDelete: "restrict",
    }),
    baseCurrency: varchar("base_currency", { length: 3 }).notNull().default("USD"),
    tradeEnabled: boolean("trade_enabled").notNull().default(false),
    immediateReconciliationEnabled: boolean("immediate_reconciliation_enabled").notNull().default(false),
    nightlyReconciliationEnabled: boolean("nightly_reconciliation_enabled").notNull().default(false),
    historicalAuditEnabled: boolean("historical_audit_enabled").notNull().default(false),
    historicalRepairEnabled: boolean("historical_repair_enabled").notNull().default(false),
    historicalBaselineVerifiedAt: timestamp("historical_baseline_verified_at", { withTimezone: true }),
    historicalRepairActivatedAt: timestamp("historical_repair_activated_at", { withTimezone: true }),
    historicalRepairActivatedBy: varchar("historical_repair_activated_by").references(() => users.id, {
      onDelete: "restrict",
    }),
    autoRepairPerItemLimit: decimal("auto_repair_per_item_limit", { precision: 20, scale: 2 }),
    autoRepairDailyLimit: decimal("auto_repair_daily_limit", { precision: 20, scale: 2 }),
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    uniquePairType: uniqueIndex("intercompany_policy_pair_type_unique").on(
      t.sourceCompanyId,
      t.destinationCompanyId,
      t.relationshipType
    ),
    destinationIdx: index("intercompany_policy_destination_idx").on(t.destinationCompanyId),
  })
);

export const intercompanyPermissionGrants = pgTable(
  "intercompany_permission_grants",
  {
    id: serial("id").primaryKey(),
    userId: varchar("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    grantingCompanyId: integer("granting_company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    relationshipId: integer("relationship_id")
      .notNull()
      .references(() => intercompanyRelationshipPolicies.id, { onDelete: "restrict" }),
    permission: varchar("permission", { length: 50 }).notNull().default("shared_charge_editor"),
    scope: varchar("scope", { length: 20 }).notNull().default("invoice"),
    invoiceKey: varchar("invoice_key", { length: 120 }),
    grantedBy: varchar("granted_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    revokedBy: varchar("revoked_by").references(() => users.id, { onDelete: "restrict" }),
  },
  (t) => ({
    userCompanyIdx: index("intercompany_grant_user_company_idx").on(t.userId, t.grantingCompanyId),
    activeGrantUnique: uniqueIndex("intercompany_grant_active_unique")
      .on(
        t.userId,
        t.grantingCompanyId,
        t.permission,
        t.scope,
        sql.raw("coalesce(invoice_key, '')"),
        sql.raw("coalesce(relationship_id, 0)")
      )
      .where(sql.raw("revoked_at IS NULL")),
  })
);
