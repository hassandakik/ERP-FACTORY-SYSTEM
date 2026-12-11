// Extracted from ./retailPos.ts
import { sql } from "drizzle-orm";
import {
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
import { companies, locations } from "./common";
import { bankAccounts, ledgerAccounts } from "./accounting";
import { posShifts } from "./pos";
import { retailProductVariants } from "./retail";
import { users } from "./users";

export const retailCashMovements = pgTable(
  "retail_cash_movements",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    locationId: integer("location_id")
      .notNull()
      .references(() => locations.id, { onDelete: "restrict" }),
    shiftId: integer("shift_id")
      .notNull()
      .references(() => posShifts.id, { onDelete: "cascade" }),
    movementType: varchar("movement_type", { length: 20 }).notNull(),
    amount: decimal("amount", { precision: 20, scale: 6 }).notNull(),
    reason: text("reason").notNull(),
    /** Wave 17 D: the reason code that chooses the counter-account (null before the wave). */
    reasonCode: varchar("reason_code", { length: 40 }),
    /** Wave 17 D: the movement's journal (RETAIL-CASH-{id}); null before the wave. */
    voucherId: integer("voucher_id"),
    idempotencyKey: varchar("idempotency_key", { length: 191 }).notNull(),
    createdBy: varchar("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    shiftIdx: index("retail_cash_movements_shift_idx").on(t.shiftId),
    companyIdempotencyUnique: uniqueIndex("retail_cash_movements_company_idempotency_unique").on(
      t.companyId,
      t.idempotencyKey
    ),
  })
);

export const retailAccountingSettings = pgTable(
  "retail_accounting_settings",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    locationId: integer("location_id").references(() => locations.id, { onDelete: "cascade" }),
    cashLedgerAccountId: integer("cash_ledger_account_id").references(() => ledgerAccounts.id, {
      onDelete: "restrict",
    }),
    cardLedgerAccountId: integer("card_ledger_account_id").references(() => ledgerAccounts.id, {
      onDelete: "restrict",
    }),
    bankLedgerAccountId: integer("bank_ledger_account_id").references(() => ledgerAccounts.id, {
      onDelete: "restrict",
    }),
    bankAccountId: integer("bank_account_id").references(() => bankAccounts.id, { onDelete: "restrict" }),
    mobileLedgerAccountId: integer("mobile_ledger_account_id").references(() => ledgerAccounts.id, {
      onDelete: "restrict",
    }),
    otherLedgerAccountId: integer("other_ledger_account_id").references(() => ledgerAccounts.id, {
      onDelete: "restrict",
    }),
    salesRevenueLedgerAccountId: integer("sales_revenue_ledger_account_id").references(() => ledgerAccounts.id, {
      onDelete: "restrict",
    }),
    inventoryAssetLedgerAccountId: integer("inventory_asset_ledger_account_id").references(() => ledgerAccounts.id, {
      onDelete: "restrict",
    }),
    cogsLedgerAccountId: integer("cogs_ledger_account_id").references(() => ledgerAccounts.id, {
      onDelete: "restrict",
    }),
    discountsLedgerAccountId: integer("discounts_ledger_account_id").references(() => ledgerAccounts.id, {
      onDelete: "restrict",
    }),
    taxPayableLedgerAccountId: integer("tax_payable_ledger_account_id").references(() => ledgerAccounts.id, {
      onDelete: "restrict",
    }),
    storeCreditLedgerAccountId: integer("store_credit_ledger_account_id").references(() => ledgerAccounts.id, {
      onDelete: "restrict",
    }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    companyIdx: index("retail_accounting_settings_company_idx").on(t.companyId),
    companyLocationUnique: uniqueIndex("retail_accounting_settings_company_location_unique")
      .on(t.companyId, t.locationId)
      .where(sql`${t.locationId} IS NOT NULL`),
    companyDefaultUnique: uniqueIndex("retail_accounting_settings_company_default_unique")
      .on(t.companyId)
      .where(sql`${t.locationId} IS NULL`),
  })
);

/**
 * Retail cash movement reason code -> counter-account (wave 17 D). A movement
 * posts its shift's cash account against the reason's account; a reason with
 * no row (or a row naming no account) is refused until it is mapped.
 */
export const retailCashReasonAccounts = pgTable(
  "retail_cash_reason_accounts",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    reasonCode: varchar("reason_code", { length: 40 }).notNull(),
    ledgerAccountId: integer("ledger_account_id").references(() => ledgerAccounts.id, { onDelete: "restrict" }),
    bankAccountId: integer("bank_account_id").references(() => bankAccounts.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    companyReasonUnique: uniqueIndex("retail_cash_reason_accounts_company_reason_unique").on(t.companyId, t.reasonCode),
  })
);

/** The applied Retail inventory opening of a company (wave 17 D): one row per company. */
export const retailInventoryOpenings = pgTable(
  "retail_inventory_openings",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    openingDate: date("opening_date").notNull(),
    voucherId: integer("voucher_id"),
    subLedgerValue: decimal("sub_ledger_value", { precision: 20, scale: 2 }).notNull(),
    ledgerBalanceBefore: decimal("ledger_balance_before", { precision: 20, scale: 2 }).notNull(),
    amount: decimal("amount", { precision: 20, scale: 2 }).notNull(),
    planHash: varchar("plan_hash", { length: 64 }).notNull(),
    appliedBy: varchar("applied_by").notNull(),
    appliedAt: timestamp("applied_at").notNull().defaultNow(),
  },
  (t) => ({
    companyUnique: uniqueIndex("retail_inventory_openings_company_unique").on(t.companyId),
  })
);

export const retailStockOperations = pgTable(
  "retail_stock_operations",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    operationType: varchar("operation_type", { length: 40 }).notNull(),
    idempotencyKey: varchar("idempotency_key", { length: 191 }).notNull(),
    referenceId: varchar("reference_id", { length: 191 }),
    createdBy: varchar("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    companyIdx: index("retail_stock_operations_company_idx").on(t.companyId),
    companyIdempotencyUnique: uniqueIndex("retail_stock_operations_company_idempotency_unique").on(
      t.companyId,
      t.idempotencyKey
    ),
  })
);

export const retailStockMovements = pgTable(
  "retail_stock_movements",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    variantId: integer("variant_id")
      .notNull()
      .references(() => retailProductVariants.id, { onDelete: "restrict" }),
    locationId: integer("location_id")
      .notNull()
      .references(() => locations.id, { onDelete: "restrict" }),
    movementType: varchar("movement_type", { length: 40 }).notNull(),
    quantityDelta: decimal("quantity_delta", { precision: 20, scale: 6 }).notNull(),
    quantityBefore: decimal("quantity_before", { precision: 20, scale: 6 }).notNull(),
    quantityAfter: decimal("quantity_after", { precision: 20, scale: 6 }).notNull(),
    eventKey: varchar("event_key", { length: 255 }).notNull(),
    referenceType: varchar("reference_type", { length: 40 }),
    referenceId: varchar("reference_id", { length: 191 }),
    createdBy: varchar("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    companyIdx: index("retail_stock_movements_company_idx").on(t.companyId),
    variantIdx: index("retail_stock_movements_variant_idx").on(t.variantId),
    locationIdx: index("retail_stock_movements_location_idx").on(t.locationId),
    createdAtIdx: index("retail_stock_movements_created_at_idx").on(t.createdAt),
    companyEventUnique: uniqueIndex("retail_stock_movements_company_event_unique").on(t.companyId, t.eventKey),
  })
);
