import {
  pgTable,
  jsonb,
  text,
  serial,
  integer,
  decimal,
  date,
  boolean,
  timestamp,
  uniqueIndex,
  index,
  check,
  varchar,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";
import { ledgerAccounts } from "./accounting";
import { companies } from "./common";
import { voucherEntries } from "./erp/vouchers";
import { users } from "./users";

export const propertyUnits = pgTable(
  "property_units",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    module: text("module").notNull().default("PROPERTIES"),
    unitType: text("unit_type").notNull(),
    locationGroup: text("location_group").notNull(),
    unitNumber: text("unit_number").notNull(),
    size: text("size"),
    dimensions: text("dimensions"),
    notes: text("notes"),
    active: boolean("active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    uniqCompanyModuleUnit: uniqueIndex("property_units_company_module_unit_unique").on(
      t.companyId,
      t.module,
      t.unitNumber
    ),
    byCompany: index("property_units_company_idx").on(t.companyId, t.module, t.unitType),
  })
);

export const insertPropertyUnitSchema = createInsertSchema(propertyUnits)
  .omit({
    id: true,
    createdAt: true,
  })
  .extend({
    unitType: z.enum(["WAREHOUSE", "SHOP"]),
    unitNumber: z.string().min(1, "Unit number required"),
    locationGroup: z.string().min(1, "Location group required"),
  });

export type InsertPropertyUnit = z.infer<typeof insertPropertyUnitSchema>;
export type PropertyUnit = typeof propertyUnits.$inferSelect;

// Migration 0095 owns this review-only table, including forced RLS and the
// runtime role's SELECT/INSERT-only privileges. It is not a property contract.
export const maliDepotContractDrafts = pgTable(
  "mali_depot_contract_drafts",
  {
    companyId: integer("company_id")
      .primaryKey()
      .references(() => companies.id, { onDelete: "restrict" }),
    unitId: integer("unit_id")
      .notNull()
      .references(() => propertyUnits.id, { onDelete: "restrict" }),
    tenantName: text("tenant_name").notNull(),
    prepaidAccountId: integer("prepaid_account_id")
      .notNull()
      .references(() => ledgerAccounts.id, { onDelete: "restrict" }),
    expenseAccountId: integer("expense_account_id")
      .notNull()
      .references(() => ledgerAccounts.id, { onDelete: "restrict" }),
    startDate: date("start_date").notNull().default("2026-01-28"),
    currency: text("currency").$type<"CFA">().notNull().default("CFA"),
    rentalAmount: decimal("rental_amount", { precision: 20, scale: 2 }).notNull().default("750000"),
    openingAmount: decimal("opening_amount", { precision: 20, scale: 2 }).notNull().default("0"),
    billingPolicy: text("billing_policy").$type<"CALENDAR_MONTH">().notNull().default("CALENDAR_MONTH"),
    status: text("status").$type<"DRAFT">().notNull().default("DRAFT"),
    createdBy: varchar("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("mali_depot_contract_drafts_company_id_check", sql`${t.companyId} = 9`),
    check("mali_depot_contract_drafts_tenant_name_check", sql`char_length(btrim(${t.tenantName})) BETWEEN 1 AND 160`),
    check("mali_depot_contract_drafts_start_date_check", sql`${t.startDate} = '2026-01-28'`),
    check("mali_depot_contract_drafts_currency_check", sql`${t.currency} = 'CFA'`),
    check("mali_depot_contract_drafts_rental_amount_check", sql`${t.rentalAmount} = 750000`),
    check("mali_depot_contract_drafts_opening_amount_check", sql`${t.openingAmount} = 0`),
    check("mali_depot_contract_drafts_billing_policy_check", sql`${t.billingPolicy} = 'CALENDAR_MONTH'`),
    check("mali_depot_contract_drafts_status_check", sql`${t.status} = 'DRAFT'`),
    check("mali_depot_contract_drafts_check", sql`${t.prepaidAccountId} <> ${t.expenseAccountId}`),
  ]
).enableRLS();

export const propertyContracts = pgTable(
  "property_contracts",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    module: text("module").notNull().default("PROPERTIES"),
    unitId: integer("unit_id")
      .notNull()
      .references(() => propertyUnits.id, { onDelete: "restrict" }),
    tenantName: text("tenant_name").notNull(),
    guaranteePeriod: text("guarantee_period"),
    guaranteeAmount: decimal("guarantee_amount", { precision: 20, scale: 2 }).notNull().default("0"),
    rentalAmount: decimal("rental_amount", { precision: 20, scale: 2 }).notNull().default("0"),
    startDate: date("start_date").notNull(),
    endDate: date("end_date"),
    status: text("status").notNull().default("ACTIVE"),
    notes: text("notes"),
    statementNote: text("statement_note"),
    guaranteePostedToStatement: boolean("guarantee_posted_to_statement").notNull().default(false),
    guaranteePostedAmount: decimal("guarantee_posted_amount", { precision: 20, scale: 2 }).default("0"),
    isInternal: boolean("is_internal").notNull().default(false),
    linkedCompanyId: integer("linked_company_id"),
    currency: text("currency").notNull().default("USD"),
    billingPolicy: text("billing_policy").notNull().default("ANNIVERSARY"),
    openingProration: text("opening_proration").notNull().default("ACTUAL_DAYS"),
    openingAmount: decimal("opening_amount", { precision: 20, scale: 2 }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    byUnit: index("property_contracts_unit_idx").on(t.unitId, t.status),
    byCompany: index("property_contracts_company_idx").on(t.companyId, t.status),
  })
);

export const insertPropertyContractSchema = createInsertSchema(propertyContracts)
  .omit({
    id: true,
    createdAt: true,
  })
  .extend({
    tenantName: z.string().min(1, "Tenant name required"),
    rentalAmount: z.union([z.string(), z.number()]).transform((v) => String(v)),
    // The contract form sends an empty string when no guarantee is required.
    // Normalize it before a numeric INSERT rather than passing '' to Postgres.
    guaranteeAmount: z
      .union([z.string(), z.number()])
      .transform((v) => String(v).trim() || "0")
      .refine((v) => /^\d+(?:\.\d{1,2})?$/.test(v), {
        message: "Guarantee amount must be a non-negative number with at most two decimals",
      })
      .optional(),
    startDate: z.string().min(1, "Start date required"),
    currency: z.string().optional(),
    billingPolicy: z.enum(["ANNIVERSARY", "CALENDAR_MONTH"]).optional(),
    openingProration: z.enum(["ACTUAL_DAYS"]).optional(),
    openingAmount: z
      .union([z.string(), z.number()])
      .transform((v) => String(v))
      .nullable()
      .optional(),
  });

export type InsertPropertyContract = z.infer<typeof insertPropertyContractSchema>;
export type PropertyContract = typeof propertyContracts.$inferSelect;

export const propertyMonthlyLedger = pgTable(
  "property_monthly_ledger",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    module: text("module").notNull().default("PROPERTIES"),
    contractId: integer("contract_id").notNull(),
    unitId: integer("unit_id")
      .notNull()
      .references(() => propertyUnits.id, { onDelete: "restrict" }),
    year: integer("year").notNull(),
    month: integer("month").notNull(),
    expectedAmount: decimal("expected_amount", { precision: 20, scale: 2 }).notNull().default("0"),
    paidAmount: decimal("paid_amount", { precision: 20, scale: 2 }).notNull().default("0"),
    notes: text("notes"),
    accrualVoucherId: integer("accrual_voucher_id"),
    usedPrepaidAccount: boolean("used_prepaid_account").notNull().default(false),
    usedAdvanceAccount: boolean("used_advance_account").notNull().default(false),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    companyIdx: index("property_monthly_ledger_company_idx").on(t.companyId),
    uniqContractPeriod: uniqueIndex("property_monthly_ledger_unique").on(t.contractId, t.year, t.month),
    byUnit: index("property_monthly_ledger_unit_idx").on(t.unitId),
  })
);

export const insertPropertyMonthlyLedgerSchema = createInsertSchema(propertyMonthlyLedger).omit({
  id: true,
  createdAt: true,
});

export type InsertPropertyMonthlyLedger = z.infer<typeof insertPropertyMonthlyLedgerSchema>;
export type PropertyMonthlyLedger = typeof propertyMonthlyLedger.$inferSelect;

export const propertyPayments = pgTable(
  "property_payments",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    module: text("module").notNull().default("PROPERTIES"),
    contractId: integer("contract_id").notNull(),
    unitId: integer("unit_id")
      .notNull()
      .references(() => propertyUnits.id, { onDelete: "restrict" }),
    ledgerRowId: integer("ledger_row_id"),
    cashAccountId: integer("cash_account_id").references(() => ledgerAccounts.id, { onDelete: "restrict" }),
    voucherId: integer("voucher_id"),
    // Only the first allocation is the source-link anchor; all split rows
    // belong to its payment group and carry their exact historical book cost.
    sourceVoucherEntryId: integer("source_voucher_entry_id").references(() => voucherEntries.id, {
      onDelete: "restrict",
    }),
    sourceBookUsd: decimal("source_book_usd", { precision: 20, scale: 2 }),
    sourceCfaPerUsd: decimal("source_cfa_per_usd", { precision: 20, scale: 10 }),
    sourceRoundingResidualCfa: decimal("source_rounding_residual_cfa", { precision: 30, scale: 12 }),
    sourceOriginalRentAccountId: integer("source_original_rent_account_id").references(() => ledgerAccounts.id, {
      onDelete: "restrict",
    }),
    sourcePrepaidAccountId: integer("source_prepaid_account_id").references(() => ledgerAccounts.id, {
      onDelete: "restrict",
    }),
    sourceVoucherDigest: text("source_voucher_digest"),
    sourceMonthPreimage: jsonb("source_month_preimage").$type<{ existed: boolean }>(),
    amount: decimal("amount", { precision: 20, scale: 2 }).notNull(),
    paymentDate: date("payment_date").notNull(),
    forYear: integer("for_year").notNull(),
    forMonth: integer("for_month").notNull(),
    notes: text("notes"),
    currency: text("currency").notNull().default("USD"),
    exchangeRate: decimal("exchange_rate", { precision: 20, scale: 6 }).notNull().default("1"),
    /**
     * Lifecycle status for this payment split row.
     * SCHEDULED — created for a future paymentDate; no voucher/ledger impact yet.
     * POSTED     — voucher created, cash credited, monthly ledger paid_amount updated.
     * VOID       — reversed/deleted; no accounting effect.
     * HISTORICAL — immutable carried-forward rental statement evidence; no cash or voucher.
     */
    postingStatus: text("posting_status").notNull().default("POSTED"),
    /** Groups all split rows that belong to the same payment transaction. */
    paymentGroupId: text("payment_group_id"),
    /** Timestamp when the row transitioned from SCHEDULED → POSTED. */
    postedAt: timestamp("posted_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    byContract: index("property_payments_contract_idx").on(t.contractId),
    byCompany: index("property_payments_company_idx").on(t.companyId, t.paymentDate),
    byStatus: index("property_payments_status_idx").on(t.companyId, t.module, t.postingStatus, t.paymentDate),
    sourceVoucherIdx: index("property_payments_historical_source_voucher_idx")
      .on(t.companyId, t.voucherId)
      .where(sql`${t.sourceVoucherEntryId} IS NOT NULL`),
    sourceVoucherUnique: uniqueIndex("property_payments_source_voucher_entry_unique").on(t.sourceVoucherEntryId),
  })
);

export const insertPropertyPaymentSchema = createInsertSchema(propertyPayments)
  .omit({
    id: true,
    createdAt: true,
    sourceVoucherEntryId: true,
    sourceBookUsd: true,
    sourceCfaPerUsd: true,
    sourceRoundingResidualCfa: true,
    sourceOriginalRentAccountId: true,
    sourcePrepaidAccountId: true,
    sourceVoucherDigest: true,
    sourceMonthPreimage: true,
  })
  .extend({
    amount: z.union([z.string(), z.number()]).transform((v) => String(v)),
    paymentDate: z.string().min(1, "Payment date required"),
    currency: z.string().optional(),
    exchangeRate: z
      .union([z.string(), z.number()])
      .transform((v) => String(v))
      .optional(),
  });

export type InsertPropertyPayment = z.infer<typeof insertPropertyPaymentSchema>;
export type PropertyPayment = typeof propertyPayments.$inferSelect;

export const rentalAutoTransferConfigs = pgTable(
  "rental_auto_transfer_configs",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    module: text("module").notNull(),
    destCompanyId: integer("dest_company_id").notNull(),
    destLedgerAccountId: integer("dest_ledger_account_id").notNull(),
    sourceCashAccountIds: integer("source_cash_account_ids").array().notNull().default([]),
    enabled: boolean("enabled").notNull().default(true),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  () => ({})
);

export const insertRentalAutoTransferConfigSchema = createInsertSchema(rentalAutoTransferConfigs)
  .omit({
    id: true,
    createdAt: true,
  })
  .extend({
    companyId: z.number().min(1),
    destCompanyId: z.number().min(1),
    destLedgerAccountId: z.number().min(1),
    module: z.enum(["PROPERTIES", "ERP", "FACTORY"]),
  });

export type InsertRentalAutoTransferConfig = z.infer<typeof insertRentalAutoTransferConfigSchema>;
export type RentalAutoTransferConfig = typeof rentalAutoTransferConfigs.$inferSelect;
