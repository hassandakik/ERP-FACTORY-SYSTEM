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
  bigint,
  primaryKey,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";
import { companies, locations } from "../common";
import { stockItems } from "../inventory";

import { employees, suppliers } from "./parties";
import { isNonNegativeNumeric, isPositiveNumeric } from "../../numericString";
import { vouchers, insertVoucherSchema, fiscalPeriodClosures } from "./vouchersHelpers";
export {
  vouchers,
  insertVoucherSchema,
  fiscalPeriodClosures,
  inventoryValueMovements,
  type FiscalCloseOpeningBalance,
} from "./vouchersHelpers";

/**
 * Gapless voucher number counters (phase 22 A, PE8/G9): one row per company,
 * number prefix (voucher type) and year, locked FOR UPDATE by
 * allocateVoucherNumberTx (server/services/accounting/voucher/voucherNumbering.ts).
 * Also created at boot by ensureRuntimeSchema.
 */
export const voucherNumberSequences = pgTable(
  "voucher_number_sequences",
  {
    companyId: integer("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    prefix: varchar("prefix", { length: 20 }).notNull(),
    year: integer("year").notNull(),
    lastValue: bigint("last_value", { mode: "number" }).notNull().default(0),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.companyId, t.prefix, t.year] }),
  })
);

export type InsertVoucher = z.infer<typeof insertVoucherSchema>;
export type Voucher = typeof vouchers.$inferSelect;

export const customers = pgTable(
  "customers",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    ledgerAccountId: integer("ledger_account_id"),
    code: varchar("code", { length: 50 }).notNull(),
    legalName: text("legal_name").notNull(),
    phone: text("phone"),
    openingBalance: decimal("opening_balance", { precision: 15, scale: 2 }).default("0"),
    openingBalanceSide: varchar("opening_balance_side", { length: 2 }).default("Dr"),
    active: boolean("active").notNull().default(true),
    statementNote: text("statement_note"),
    paymentTermsDays: integer("payment_terms_days"),
    deletedAt: timestamp("deleted_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    uniqueCompanyCode: uniqueIndex("customers_company_code_unique").on(t.companyId, t.code),
  })
);

export const insertCustomerSchema = createInsertSchema(customers)
  .omit({
    id: true,
    createdAt: true,
    code: true,
  })
  .extend({
    companyId: z.number().min(1, "Company is required"),
    legalName: z.string().min(1, "Legal name is required"),
    openingBalance: z.string().optional(),
    openingBalanceSide: z.enum(["Dr", "Cr"]).optional().or(z.literal("")),
    ledgerAccountId: z.number().optional(),
    paymentTermsDays: z.number().int().positive().optional().nullable(),
  });

export type InsertCustomer = z.infer<typeof insertCustomerSchema>;
export type Customer = typeof customers.$inferSelect;

export const voucherEntries = pgTable(
  "voucher_entries",
  {
    id: serial("id").primaryKey(),
    voucherId: integer("voucher_id")
      .notNull()
      .references(() => vouchers.id, { onDelete: "cascade" }),
    // DB-managed tenant key. The BEFORE trigger in migration 0016 always
    // overwrites the fail-closed sentinel from the canonical parent voucher.
    companyId: integer("company_id").notNull().default(0),
    ledgerAccountId: integer("ledger_account_id"),
    bankAccountId: integer("bank_account_id"),
    fixedAssetId: integer("fixed_asset_id"),
    supplierId: integer("supplier_id").references(() => suppliers.id, { onDelete: "restrict" }),
    employeeId: integer("employee_id").references(() => employees.id, { onDelete: "restrict" }),
    customerId: integer("customer_id").references(() => customers.id, { onDelete: "restrict" }),
    factorySupplierId: integer("factory_supplier_id"),
    debitAmount: decimal("debit_amount", { precision: 20, scale: 2 }).default("0"),
    creditAmount: decimal("credit_amount", { precision: 20, scale: 2 }).default("0"),
    narration: text("narration"),
    // ── Dual-currency fields (Phase 1 multi-currency accounting) ─────────────
    // Added as nullable so all existing rows remain valid without a data migration.
    // New writes fill all 7 fields via normalizeVoucherEntryAmounts().
    // Existing rows are backfilled via scripts/backfill-voucher-entry-currency-amounts.mjs.
    //
    // debitAmount / creditAmount (above) are redefined as backward-compatible
    // historical BASE-CURRENCY (USD) amounts for all newly posted vouchers.
    // Legacy rows that stored CFA directly must be repaired by the backfill script.
    /** ISO-4217 code of the original transaction currency (e.g. "XOF", "ZMW", "USD"). */
    transactionCurrency: varchar("transaction_currency", { length: 3 }),
    /** Transaction-currency debit amount at time of posting (6 dp). */
    transactionDebitAmount: decimal("transaction_debit_amount", { precision: 20, scale: 6 }),
    /** Transaction-currency credit amount at time of posting (6 dp). */
    transactionCreditAmount: decimal("transaction_credit_amount", { precision: 20, scale: 6 }),
    /** Historical base-currency (USD) debit amount (6 dp). Equals debitAmount for new rows. */
    baseDebitAmount: decimal("base_debit_amount", { precision: 20, scale: 6 }),
    /** Historical base-currency (USD) credit amount (6 dp). Equals creditAmount for new rows. */
    baseCreditAmount: decimal("base_credit_amount", { precision: 20, scale: 6 }),
    /** Exchange rate used at posting time (10 dp). Semantics depend on rateConvention. */
    historicalExchangeRate: decimal("historical_exchange_rate", { precision: 20, scale: 10 }),
    /**
     * Rate convention:
     *  IDENTITY             – transaction currency IS the base currency
     *  TRANSACTION_PER_BASE – rate = transaction-currency units per 1 base unit (CFA or ZMW per USD)
     *  BASE_PER_TRANSACTION – rate = base units per 1 transaction unit (reserved)
     */
    rateConvention: varchar("rate_convention", { length: 30 }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    voucherIdx: index("voucher_entries_voucher_idx").on(t.voucherId),
    companyIdx: index("voucher_entries_company_idx").on(t.companyId),
    customerIdx: index("voucher_entries_customer_idx").on(t.customerId),
    ledgerAccountIdx: index("voucher_entries_ledger_account_idx").on(t.ledgerAccountId),
    ledgerVoucherIdx: index("voucher_entries_ledger_voucher_idx").on(t.ledgerAccountId, t.voucherId),
  })
);

export const insertVoucherEntrySchema = createInsertSchema(voucherEntries)
  .omit({
    id: true,
    companyId: true,
    createdAt: true,
  })
  .extend({
    voucherId: z.number().min(1, "Voucher is required"),
    ledgerAccountId: z.number().optional(),
    bankAccountId: z.number().optional(),
    fixedAssetId: z.number().optional(),
    supplierId: z.number().optional(),
    employeeId: z.number().optional(),
    customerId: z.number().optional(),
    factorySupplierId: z.number().optional(),
    debitAmount: z.string().optional(),
    creditAmount: z.string().optional(),
  });

export type InsertVoucherEntry = z.infer<typeof insertVoucherEntrySchema>;
export type VoucherEntry = typeof voucherEntries.$inferSelect;

export const creditNoteItems = pgTable("credit_note_items", {
  id: serial("id").primaryKey(),
  voucherId: integer("voucher_id")
    .notNull()
    .references(() => vouchers.id, { onDelete: "cascade" }),
  stockItemId: integer("stock_item_id")
    .notNull()
    .references(() => stockItems.id, { onDelete: "restrict" }),
  locationId: integer("location_id")
    .notNull()
    .references(() => locations.id, { onDelete: "restrict" }),
  quantity: decimal("quantity", { precision: 15, scale: 3 }).notNull(),
  rate: decimal("rate", { precision: 20, scale: 2 }).notNull(),
  inventoryCost: decimal("inventory_cost", { precision: 20, scale: 2 }).notNull().default("0"),
  totalValue: decimal("total_value", { precision: 20, scale: 2 }).notNull(),
  // Wave 11: the exact sub-ledger value the line moved; null on legacy lines.
  valueMoved: decimal("value_moved", { precision: 20, scale: 2 }),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const insertCreditNoteItemSchema = createInsertSchema(creditNoteItems)
  .omit({
    id: true,
    createdAt: true,
  })
  .extend({
    voucherId: z.number().min(1, "Voucher is required"),
    stockItemId: z.number().min(1, "Stock item is required"),
    locationId: z.number().min(1, "Location is required"),
    quantity: z.string().refine(isPositiveNumeric, "Quantity must be positive"),
    rate: z.string().refine(isNonNegativeNumeric, "Rate must be non-negative"),
    totalValue: z.string(),
  });

export type InsertCreditNoteItem = z.infer<typeof insertCreditNoteItemSchema>;
export type CreditNoteItem = typeof creditNoteItems.$inferSelect;

export const insertFiscalPeriodClosureSchema = createInsertSchema(fiscalPeriodClosures)
  .omit({
    id: true,
    createdAt: true,
    closureDate: true,
  })
  .extend({
    companyId: z.number().min(1, "Company is required"),
    periodStartDate: z.string().min(1, "Period start date is required"),
    periodEndDate: z.string().min(1, "Period end date is required"),
    closedByUserId: z.string().min(1, "User is required"),
    closingVoucherId: z.number().min(1, "Closing voucher is required"),
    retainedEarningsAccountId: z.number().min(1, "Retained earnings account is required"),
    totalIncome: z.string(),
    totalExpense: z.string(),
    netIncome: z.string(),
    status: z.enum(["CLOSED", "REOPENED"]).optional(),
    notes: z.string().optional(),
  });

export type InsertFiscalPeriodClosure = z.infer<typeof insertFiscalPeriodClosureSchema>;
export type FiscalPeriodClosure = typeof fiscalPeriodClosures.$inferSelect;

/**
 * Perpetual-inventory cut-over per company (2026-10 accounting audit, wave 8).
 * One row once an Owner applies the opening inventory journal; documents dated
 * on or after `effectiveFrom` then post under perpetual inventory. Also created
 * at boot by ensureInventoryCutoverSchema (production skips schema pushes).
 */
export const glInventoryCutovers = pgTable("gl_inventory_cutovers", {
  companyId: integer("company_id")
    .primaryKey()
    .references(() => companies.id, { onDelete: "restrict" }),
  effectiveFrom: date("effective_from").notNull(),
  status: text("status").notNull().default("ACTIVE"),
  openingVoucherId: integer("opening_voucher_id").references(() => vouchers.id, { onDelete: "restrict" }),
  openingPlan: jsonb("opening_plan").notNull(),
  appliedBy: text("applied_by"),
  appliedAt: timestamp("applied_at").notNull().defaultNow(),
});
