// Extracted from ./vouchers.ts
import {
  pgTable,
  text,
  varchar,
  serial,
  integer,
  decimal,
  date,
  boolean,
  timestamp,
  uniqueIndex,
  index,
  jsonb,
  bigserial,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";
import { companies, locations } from "../common";
import { ledgerAccounts } from "../accounting";
import { users } from "../users";

export const vouchers = pgTable(
  "vouchers",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    locationId: integer("location_id").references(() => locations.id, { onDelete: "restrict" }),
    locationName: text("location_name"),
    voucherNumber: varchar("voucher_number", { length: 100 }).notNull().unique(),
    voucherType: text("voucher_type").notNull(),
    voucherDate: date("voucher_date").notNull(),
    description: text("description"),
    totalAmount: decimal("total_amount", { precision: 20, scale: 2 }).notNull(),
    currency: varchar("currency", { length: 3 }).notNull().default("USD"),
    optional: boolean("optional").notNull().default(false),
    shiftId: integer("shift_id"),
    exchangeRate: decimal("exchange_rate", { precision: 20, scale: 6 }),
    sourceModule: text("source_module").default("ERP"),
    isCreditSale: boolean("is_credit_sale").default(false),
    clientSaleId: varchar("client_sale_id", { length: 36 }),
    deletedAt: timestamp("deleted_at"),
    effectiveDate: date("effective_date"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    // Phase 21 (A), AT3: kept by the database trigger from the request's actor
    // setting (server/services/audit/voucherAuditTrigger.ts); never written by
    // the application. NULL = written before tracking.
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
    deletedBy: text("deleted_by"),
    /** The number before a retirement renamed it `{number}~DEL{id}`. */
    originalVoucherNumber: varchar("original_voucher_number", { length: 100 }),
    // Phase 22 (A), PE9: the voucher this one reverses (reverseVoucherTx). At
    // most one live reversal per original (partial unique index below).
    // Phase 22 (A), D3: written by the central posting engine, which balances
    // the voucher exactly (ROUNDING line); the balance guard then allows no
    // base difference. Set once (the guard's marker trigger refuses clearing it).
    postedByEngine: boolean("posted_by_engine").notNull().default(false),
    // NO ACTION (checked at the end of the statement), so a company cleanup
    // deleting both vouchers in one statement works; the original alone cannot go.
    reversalOfVoucherId: integer("reversal_of_voucher_id").references((): AnyPgColumn => vouchers.id),
  },
  (t) => ({
    companyIdx: index("vouchers_company_idx").on(t.companyId),
    companyDateIdx: index("vouchers_company_date_idx").on(t.companyId, t.voucherDate),
    reversalOfUnique: uniqueIndex("vouchers_reversal_of_live_unique")
      .on(t.reversalOfVoucherId)
      .where(sql`reversal_of_voucher_id IS NOT NULL AND deleted_at IS NULL`),
  })
);

export const insertVoucherSchema = createInsertSchema(vouchers)
  .omit({
    id: true,
    createdAt: true,
    createdBy: true,
    updatedBy: true,
    deletedBy: true,
    originalVoucherNumber: true,
    reversalOfVoucherId: true,
    postedByEngine: true,
  })
  .extend({
    companyId: z.number().min(1, "Company is required"),
    locationId: z.number().optional(),
    locationName: z.string().optional(),
    voucherNumber: z.string().min(1, "Voucher number is required"),
    voucherType: z.enum([
      "Payment",
      "Receipt",
      "Journal",
      "Sales",
      "Purchase",
      "Contra",
      "Stock Transfer",
      "Consumption",
      "Credit Note",
      "Debit Note",
    ]),
    voucherDate: z.string().min(1, "Voucher date is required"),
    totalAmount: z.string().min(1, "Total amount is required"),
    currency: z.enum(["USD", "CFA", "ZMW"]).default("USD"),
    optional: z.boolean().optional().default(false),
    shiftId: z.number().optional(),
    exchangeRate: z.string().optional(),
    sourceModule: z.enum(["ERP", "FACTORY"]).optional().default("ERP"),
    isCreditSale: z.boolean().optional(),
    effectiveDate: z.string().optional().nullable(),
  });

export interface FiscalCloseOpeningBalance {
  accountId: number;
  openingBalance: string;
  openingBalanceSide: string;
}

export const fiscalPeriodClosures = pgTable(
  "fiscal_period_closures",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    periodStartDate: date("period_start_date").notNull(),
    periodEndDate: date("period_end_date").notNull(),
    closureDate: timestamp("closure_date").notNull().defaultNow(),
    closedByUserId: varchar("closed_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    closingVoucherId: integer("closing_voucher_id")
      .notNull()
      .unique()
      .references(() => vouchers.id, { onDelete: "restrict" }),
    retainedEarningsAccountId: integer("retained_earnings_account_id")
      .notNull()
      .references(() => ledgerAccounts.id, { onDelete: "restrict" }),
    totalIncome: decimal("total_income", { precision: 15, scale: 2 }).notNull(),
    totalExpense: decimal("total_expense", { precision: 15, scale: 2 }).notNull(),
    netIncome: decimal("net_income", { precision: 15, scale: 2 }).notNull(),
    status: text("status").notNull().default("CLOSED"),
    notes: text("notes"),
    /** Income/Expense opening balances the close zeroed, so a reopen can restore them. */
    openingBalanceSnapshot: jsonb("opening_balance_snapshot").$type<FiscalCloseOpeningBalance[]>(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    uniqueCompanyPeriod: uniqueIndex("fiscal_closures_company_period_unique").on(t.companyId, t.periodEndDate),
  })
);

/**
 * Dated evidence of stock sub-ledger movements that leave no document line
 * (wave 15): the lines of every INV-MOVE source (quick adjustments, archive and
 * restore, location imports, cost corrections, readiness resolutions, ...),
 * recorded before and after the cut-over and replaced whole with their source.
 * The as-of stock valuation replays them by movement date. Also created at
 * boot by ensureInventoryCutoverSchema (same names, no foreign keys).
 */
export const inventoryValueMovements = pgTable(
  "inventory_value_movements",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    companyId: integer("company_id").notNull(),
    sourceNumber: text("source_number").notNull(),
    sourceType: text("source_type").notNull(),
    sourceId: text("source_id").notNull(),
    movementDate: date("movement_date").notNull(),
    stockItemId: integer("stock_item_id"),
    locationId: integer("location_id"),
    quantityDelta: decimal("quantity_delta", { precision: 18, scale: 3 }),
    valueDelta: decimal("value_delta", { precision: 20, scale: 2 }).notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    companyDateIdx: index("inventory_value_movements_company_date_idx").on(t.companyId, t.movementDate),
    companySourceIdx: index("inventory_value_movements_company_source_idx").on(t.companyId, t.sourceNumber),
  })
);
