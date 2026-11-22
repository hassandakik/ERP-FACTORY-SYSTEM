// Extracted from ./raw-stock-mix.ts
import {
  pgTable,
  text,
  varchar,
  serial,
  integer,
  decimal,
  date,
  timestamp,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";
import { locations } from "../common";
import { ledgerAccounts } from "../accounting";
import { factoryContainers, factorySuppliers } from "./suppliers-containers";
import { isNonNegativeNumeric, isPositiveNumeric } from "../../numericString";

// ─── Factory Raw Stock ────────────────────────────────────────────────────────
export const factoryRawStock = pgTable(
  "factory_raw_stock",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    containerId: integer("container_id")
      .notNull()
      .references(() => factoryContainers.id, { onDelete: "restrict" }),
    receivedKg: decimal("received_kg", { precision: 15, scale: 3 }).notNull(),
    usedKg: decimal("used_kg", { precision: 15, scale: 3 }).notNull().default("0"),
    // scale 7 — at typical container volumes (20k+ kg) rounding on cost/kg compounds into
    // a multi-dollar swing on the total landed cost, and disagrees with suppliers' own
    // Excel reconciliations computed at full precision. Every cost-per-KG column in the
    // Factory module is 7dp; rates and prices that a user types in stay at 6.
    costPerKg: decimal("cost_per_kg", { precision: 20, scale: 7 }).notNull().default("0"),
    costPerKgUsd: decimal("cost_per_kg_usd", { precision: 20, scale: 7 }),
    commissionPersonName: text("commission_person_name"),
    commissionAmount: decimal("commission_amount", { precision: 20, scale: 4 }),
    commissionCurrencyCode: varchar("commission_currency_code", { length: 10 }),
    commissionFxRateToUsd: decimal("commission_fx_rate_to_usd", { precision: 20, scale: 8 }),
    commissionAmountUsd: decimal("commission_amount_usd", { precision: 20, scale: 4 }),
    commissionLedgerAccountId: integer("commission_ledger_account_id"),
    commissionSupplierId: integer("commission_supplier_id").references(() => factorySuppliers.id, {
      onDelete: "restrict",
    }),
    offloadedAt: timestamp("offloaded_at").notNull().defaultNow(),
    deletedAt: timestamp("deleted_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    uniqueCompanyContainer: uniqueIndex("factory_raw_stock_company_container_unique").on(t.companyId, t.containerId),
  })
);

export const insertFactoryRawStockSchema = createInsertSchema(factoryRawStock)
  .omit({
    id: true,
    createdAt: true,
    deletedAt: true,
  })
  .extend({
    companyId: z.number().min(1, "Company is required"),
    containerId: z.number().min(1, "Container is required"),
    receivedKg: z.string().refine(isPositiveNumeric, "Received kg must be positive"),
    usedKg: z.string().optional(),
    costPerKg: z.string().refine(isNonNegativeNumeric, "Cost per kg must be non-negative"),
    costPerKgUsd: z.string().optional().nullable(),
    commissionPersonName: z.string().optional().nullable(),
    commissionAmount: z.string().optional().nullable(),
    commissionCurrencyCode: z.string().optional().nullable(),
    commissionFxRateToUsd: z.string().optional().nullable(),
    commissionAmountUsd: z.string().optional().nullable(),
    commissionLedgerAccountId: z.number().optional().nullable(),
    commissionSupplierId: z.number().optional().nullable(),
  });

// ─── Factory Raw Material Adjustments ────────────────────────────────────────
export const factoryRawMaterialAdjustments = pgTable(
  "factory_raw_material_adjustments",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    date: varchar("date", { length: 20 }).notNull(),
    type: varchar("type", { length: 10 }).notNull(),
    kg: decimal("kg", { precision: 15, scale: 3 }).notNull(),
    costPerKg: decimal("cost_per_kg", { precision: 20, scale: 7 }).default("0"),
    currencyCode: varchar("currency_code", { length: 10 }).default("USD"),
    supplierId: integer("supplier_id").references(() => factorySuppliers.id, { onDelete: "restrict" }),
    materialLabel: varchar("material_label", { length: 200 }),
    notes: text("notes"),
    reference: varchar("reference", { length: 200 }),
    deletedAt: timestamp("deleted_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    /** Explicit valuation basis for ADD adjustments used by Historical Replay.
     *  QUANTITY_ONLY: adds kg without shifting rate.
     *  VALUED_TRANSFER: adds both kg and USD value to moving average.
     *  OPENING_BALANCE: establishes opening stock quantity and value.
     *  NULL on historical rows with cost → surfaces as ADJUSTMENT_VALUATION_UNCLASSIFIED. */
    valuationBasis: varchar("valuation_basis", { length: 30 }),
  },
  (t) => ({
    companyIdx: index("factory_raw_material_adjustments_company_idx").on(t.companyId),
  })
);

// ─── Factory Supplier Payments ────────────────────────────────────────────────
export const factorySupplierPayments = pgTable(
  "factory_supplier_payments",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    supplierId: integer("supplier_id")
      .notNull()
      .references(() => factorySuppliers.id, { onDelete: "restrict" }),
    date: varchar("date", { length: 20 }).notNull(),
    amount: decimal("amount", { precision: 20, scale: 4 }).notNull(),
    currencyCode: varchar("currency_code", { length: 10 }).notNull().default("USD"),
    fxRateToUsd: decimal("fx_rate_to_usd", { precision: 20, scale: 8 }).notNull().default("1"),
    amountUsd: decimal("amount_usd", { precision: 20, scale: 4 }).notNull(),
    paidFromAccountId: integer("paid_from_account_id").references(() => ledgerAccounts.id, { onDelete: "restrict" }),
    notes: text("notes"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    companyIdx: index("factory_supplier_payments_company_idx").on(t.companyId),
  })
);

// ─── Factory Supplier FX Transfers ───────────────────────────────────────────
export const factorySupplierFxTransfers = pgTable(
  "factory_supplier_fx_transfers",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    fromSupplierId: integer("from_supplier_id").notNull(),
    toSupplierId: integer("to_supplier_id").notNull(),
    date: varchar("date", { length: 20 }).notNull(),
    fromCurrencyCode: varchar("from_currency_code", { length: 10 }).notNull(),
    fromAmount: decimal("from_amount", { precision: 20, scale: 4 }).notNull(),
    fxRateToUsd: decimal("fx_rate_to_usd", { precision: 20, scale: 8 }).notNull(),
    toAmountUsd: decimal("to_amount_usd", { precision: 20, scale: 4 }).notNull(),
    notes: text("notes"),
    sourceType: text("source_type"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    companyIdx: index("factory_supplier_fx_transfers_company_idx").on(t.companyId),
  })
);

// ─── Factory FX Allocations ───────────────────────────────────────────────────
export const factoryFxAllocations = pgTable(
  "factory_fx_allocations",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    fxTransferId: integer("fx_transfer_id").notNull(),
    containerId: integer("container_id")
      .notNull()
      .references(() => factoryContainers.id, { onDelete: "restrict" }),
    sourceType: varchar("source_type", { length: 20 }).notNull().default("supplier"),
    allocatedAmount: decimal("allocated_amount", { precision: 20, scale: 4 }).notNull(),
    currencyCode: varchar("currency_code", { length: 10 }).notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    fxTransferIdx: index("factory_fx_alloc_transfer_idx").on(t.fxTransferId),
    containerIdx: index("factory_fx_alloc_container_idx").on(t.containerId),
    companyIdx: index("factory_fx_alloc_company_idx").on(t.companyId),
  })
);

// ─── Factory Mix Batches ──────────────────────────────────────────────────────
export const factoryMixBatches = pgTable(
  "factory_mix_batches",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    batchCode: varchar("batch_code", { length: 50 }).notNull(),
    batchNumber: text("batch_number").default(""),
    name: text("name"),
    totalWeightKg: decimal("total_weight_kg", { precision: 15, scale: 3 }).notNull().default("0"),
    usedKg: decimal("used_kg", { precision: 15, scale: 3 }).notNull().default("0"),
    // 7dp, matching factory_mix_batch_sources and factory_bales. The July 2026
    // precision migration ALTERs all three tables to NUMERIC(20,7), but this
    // table's declaration was left at 6dp / 2dp - so whichever ran last decided
    // the column, and `drizzle-kit push` and application boot disagreed about
    // the same database. The migration is the intended value; this now agrees
    // with it. Widening only, so no existing value can be truncated.
    costPerKg: decimal("cost_per_kg", { precision: 20, scale: 7 }).notNull().default("0"),
    totalCost: decimal("total_cost", { precision: 20, scale: 7 }).notNull().default("0"),
    notes: text("notes"),
    status: text("status").notNull().default("OPEN"),
    operatorUser: text("operator_user"),
    batchDate: date("batch_date"),
    carryForwardFromId: integer("carry_forward_from_id"),
    deletedAt: timestamp("deleted_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    companyIdx: index("factory_mix_batches_company_idx").on(t.companyId),
  })
);

// ─── Factory Pressing Batches ─────────────────────────────────────────────────
export const factoryPressingBatches = pgTable(
  "factory_pressing_batches",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    mixBatchId: integer("mix_batch_id"),
    productId: integer("product_id"),
    expectedCount: integer("expected_count").notNull().default(0),
    status: text("status").notNull().default("PENDING"),
    notes: text("notes"),
    // users.id is a varchar, and startup migration 002 converts this column to
    // character varying. Declaring it as integer made `drizzle-kit push` fail
    // against any database where that migration had already run.
    createdBy: varchar("created_by"),
    finalizedAt: timestamp("finalized_at"),
    finalizedLocationId: integer("finalized_location_id").references(() => locations.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    companyIdx: index("factory_pressing_batches_company_idx").on(t.companyId),
  })
);
