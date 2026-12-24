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
  unique,
  index,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";
import { locations } from "../common";
import { factoryContainers, factorySuppliers } from "./suppliers-containers";
import { isNonNegativeNumeric, isPositiveNumeric } from "../../numericString";
import {
  factoryRawStock,
  insertFactoryRawStockSchema,
  factoryRawMaterialAdjustments,
  factorySupplierPayments,
  factorySupplierFxTransfers,
  factoryFxAllocations,
  factoryMixBatches,
  factoryPressingBatches,
} from "./raw-stock-mix-helpers";
export {
  factoryRawStock,
  insertFactoryRawStockSchema,
  factoryRawMaterialAdjustments,
  factorySupplierPayments,
  factorySupplierFxTransfers,
  factoryFxAllocations,
  factoryMixBatches,
  factoryPressingBatches,
} from "./raw-stock-mix-helpers";

export type InsertFactoryRawStock = z.infer<typeof insertFactoryRawStockSchema>;
export type FactoryRawStock = typeof factoryRawStock.$inferSelect;

export type FactoryRawMaterialAdjustment = typeof factoryRawMaterialAdjustments.$inferSelect;

export const insertFactorySupplierPaymentSchema = createInsertSchema(factorySupplierPayments).omit({
  id: true,
  createdAt: true,
});

export type InsertFactorySupplierPayment = z.infer<typeof insertFactorySupplierPaymentSchema>;
export type FactorySupplierPayment = typeof factorySupplierPayments.$inferSelect;

export const insertFactorySupplierFxTransferSchema = createInsertSchema(factorySupplierFxTransfers).omit({
  id: true,
  createdAt: true,
});

export type InsertFactorySupplierFxTransfer = z.infer<typeof insertFactorySupplierFxTransferSchema>;
export type FactorySupplierFxTransfer = typeof factorySupplierFxTransfers.$inferSelect;

export type FactoryFxAllocation = typeof factoryFxAllocations.$inferSelect;

export const insertFactoryMixBatchSchema = createInsertSchema(factoryMixBatches)
  .omit({
    id: true,
    createdAt: true,
    updatedAt: true,
    deletedAt: true,
  })
  .extend({
    companyId: z.number().min(1, "Company is required"),
    batchCode: z.string().optional(),
    name: z.string().optional(),
    totalWeightKg: z.string().refine(isPositiveNumeric, "Total weight must be positive"),
    totalCost: z.string().refine(isNonNegativeNumeric, "Total cost must be non-negative"),
    costPerKg: z.string().refine(isNonNegativeNumeric, "Cost per kg must be non-negative"),
    usedKg: z.string().optional(),
    status: z.enum(["ACTIVE", "COMPLETED", "OPEN", "CLOSED", "CARRY_FORWARD"]).optional(),
    operatorUser: z.string().optional().nullable(),
    batchDate: z.string().optional().nullable(),
    carryForwardFromId: z.number().optional().nullable(),
  });

export type InsertFactoryMixBatch = z.infer<typeof insertFactoryMixBatchSchema>;
export type FactoryMixBatch = typeof factoryMixBatches.$inferSelect;

// ─── Factory Mix Batch Sources ────────────────────────────────────────────────
export const factoryMixBatchSources = pgTable("factory_mix_batch_sources", {
  id: serial("id").primaryKey(),
  mixBatchId: integer("mix_batch_id").notNull(),
  containerId: integer("container_id").references(() => factoryContainers.id, { onDelete: "restrict" }),
  supplierId: integer("supplier_id").references(() => factorySuppliers.id, { onDelete: "restrict" }),
  sourceBatchId: integer("source_batch_id"),
  sourceType: text("source_type").default("SUPPLIER"),
  sourceId: integer("source_id"),
  weightKg: decimal("weight_kg", { precision: 15, scale: 3 }).notNull(),
  quantityKg: decimal("quantity_kg", { precision: 15, scale: 3 }).default("0"),
  costPerKg: decimal("cost_per_kg", { precision: 20, scale: 7 }).notNull(),
  totalCost: decimal("total_cost", { precision: 20, scale: 7 }).notNull(),
  notes: text("notes"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  /** Explicit inventory ownership: which supplier's raw-material kg were consumed.
   *  NULL for BATCH sources (upstream batch already deducted quantities).
   *  NULL when no supplier can be resolved (reported as INVENTORY_SUPPLIER_UNRESOLVED). */
  inventorySupplierId: integer("inventory_supplier_id").references(() => factorySuppliers.id, { onDelete: "restrict" }),
});

export const insertFactoryMixBatchSourceSchema = createInsertSchema(factoryMixBatchSources)
  .omit({
    id: true,
    createdAt: true,
  })
  .extend({
    mixBatchId: z.number().min(1, "Mix batch is required"),
    containerId: z.number().optional().nullable(),
    supplierId: z.number().optional().nullable(),
    sourceBatchId: z.number().optional().nullable(),
    weightKg: z.string().refine(isPositiveNumeric, "Weight must be positive"),
    costPerKg: z.string().refine(isNonNegativeNumeric, "Cost per kg must be non-negative"),
    totalCost: z.string().refine(isNonNegativeNumeric, "Total cost must be non-negative"),
  });

export type InsertFactoryMixBatchSource = z.infer<typeof insertFactoryMixBatchSourceSchema>;
export type FactoryMixBatchSource = typeof factoryMixBatchSources.$inferSelect;

// ─── Factory Daily Usages ─────────────────────────────────────────────────────
export const factoryDailyUsages = pgTable(
  "factory_daily_usages",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    mixBatchId: integer("mix_batch_id").notNull(),
    kgUsed: decimal("kg_used", { precision: 15, scale: 3 }).notNull(),
    operatorUser: text("operator_user"),
    usedDate: date("used_date")
      .notNull()
      .default(sql`CURRENT_DATE`),
    notes: text("notes"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    companyIdx: index("factory_daily_usages_company_idx").on(t.companyId),
  })
);

export const insertFactoryDailyUsageSchema = createInsertSchema(factoryDailyUsages).omit({
  id: true,
  createdAt: true,
});

export type InsertFactoryDailyUsage = z.infer<typeof insertFactoryDailyUsageSchema>;
export type FactoryDailyUsage = typeof factoryDailyUsages.$inferSelect;

export const insertFactoryPressingBatchSchema = createInsertSchema(factoryPressingBatches).omit({
  id: true,
  createdAt: true,
});

export type InsertFactoryPressingBatch = z.infer<typeof insertFactoryPressingBatchSchema>;
export type FactoryPressingBatch = typeof factoryPressingBatches.$inferSelect;

// ─── Factory Bales ────────────────────────────────────────────────────────────
export const factoryBales = pgTable(
  "factory_bales",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    mixBatchId: integer("mix_batch_id"),
    productId: integer("product_id"),
    pressingBatchId: integer("pressing_batch_id"),
    erpLocationId: integer("erp_location_id").references(() => locations.id, { onDelete: "restrict" }),
    baleCode: varchar("bale_code", { length: 50 }).notNull(),
    referenceNumber: varchar("reference_number", { length: 100 }).notNull(),
    articleCode: varchar("article_code", { length: 50 }),
    productName: text("product_name"),
    productNameAr: text("product_name_ar"),
    category: text("category"),
    categoryAr: text("category_ar"),
    grade: text("grade"),
    quantity: integer("quantity").notNull().default(1),
    weightKg: decimal("weight_kg", { precision: 15, scale: 3 }).notNull(),
    costPerKg: decimal("cost_per_kg", { precision: 20, scale: 7 }).notNull().default("0"),
    totalCost: decimal("total_cost", { precision: 20, scale: 7 }).notNull().default("0"),
    status: text("status").notNull().default("PENDING_PRESSING"),
    pressedAt: timestamp("pressed_at").defaultNow(),
    finalizedAt: timestamp("finalized_at"),
    finalizedBy: integer("finalized_by"),
    workerName: text("worker_name"),
    stockEntryDate: date("stock_entry_date"),
    importBatchId: integer("import_batch_id"),
    deletedAt: timestamp("deleted_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    uniqueCompanyRef: uniqueIndex("factory_bales_company_ref_unique").on(t.companyId, t.referenceNumber),
    // Tenant-paired FK target for physical pressing confirmations. Declared as
    // a table constraint so drizzle-kit creates it inline, before the composite
    // foreign key in factory_pressing_confirmations references it. Startup
    // stage 037 creates the same-named unique index for the runtime path.
    pressingTenantIdUnique: unique("factory_bales_pressing_tenant_id_uk").on(t.companyId, t.id),
    statusIdx: index("factory_bales_status_idx").on(t.status),
    pressingBatchIdx: index("factory_bales_pressing_batch_idx").on(t.pressingBatchId),
    mixBatchIdx: index("factory_bales_mix_batch_idx").on(t.mixBatchId),
    companyIdx: index("factory_bales_company_idx").on(t.companyId),
    productIdx: index("factory_bales_product_idx").on(t.productId),
    companyStatusIdx: index("factory_bales_company_status_idx").on(t.companyId, t.status),
    companyNewestIdx: index("factory_bales_company_newest_idx").on(
      t.companyId,
      t.createdAt.desc().nullsFirst(),
      t.id.desc().nullsFirst()
    ),
    companyProductionDateIdx: index("factory_bales_company_production_date_idx").on(
      t.companyId,
      sql`COALESCE(${t.stockEntryDate}, ${t.createdAt}::date)`
    ),
    companyOtherRefNumericIdx: index("idx_factory_bales_company_other_ref_numeric")
      .on(
        t.companyId,
        sql`length(ltrim(regexp_replace(${t.referenceNumber}, '[^0-9]', '', 'g'), '0'))`,
        sql`(ltrim(regexp_replace(${t.referenceNumber}, '[^0-9]', '', 'g'), '0') COLLATE "C")`
      )
      .where(sql`${t.referenceNumber} !~ '^REF[0-9]+' AND ${t.referenceNumber} ~ '[0-9]'`),
  })
);

export const insertFactoryBaleSchema = createInsertSchema(factoryBales)
  .omit({
    id: true,
    createdAt: true,
    updatedAt: true,
    deletedAt: true,
  })
  .extend({
    companyId: z.number().min(1, "Company is required"),
    mixBatchId: z.number().optional().nullable(),
    productId: z.number().optional().nullable(),
    pressingBatchId: z.number().optional().nullable(),
    erpLocationId: z.number().optional().nullable(),
    baleCode: z.string().min(1, "Bale code is required"),
    referenceNumber: z.string().min(1, "Reference number is required"),
    articleCode: z.string().optional().nullable(),
    productName: z.string().optional().nullable(),
    productNameAr: z.string().optional().nullable(),
    category: z.string().optional().nullable(),
    categoryAr: z.string().optional().nullable(),
    grade: z.string().optional().nullable(),
    weightKg: z.string().refine(isPositiveNumeric, "Weight must be positive"),
    costPerKg: z.string().optional(),
    totalCost: z.string().optional(),
    status: z
      .enum(["PENDING_PRESSING", "IN_STOCK", "RESERVED_FOR_ORDER", "FINALIZED", "SOLD", "DISPATCHED", "DELETED"])
      .optional(),
    pressedAt: z.string().optional().nullable(),
    finalizedAt: z.string().optional().nullable(),
    finalizedBy: z.number().optional().nullable(),
  });

export type InsertFactoryBale = z.infer<typeof insertFactoryBaleSchema>;
export type FactoryBale = typeof factoryBales.$inferSelect;

// ─── Factory Bale Sequences ───────────────────────────────────────────────────
export const factoryBaleSequences = pgTable(
  "factory_bale_sequences",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    nextNumber: integer("next_number").notNull().default(1),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    uniqueCompanyId: uniqueIndex("factory_bale_sequences_company_unique").on(t.companyId),
  })
);

export type FactoryBaleSequence = typeof factoryBaleSequences.$inferSelect;

// ─── Factory Bale Import Batches ──────────────────────────────────────────────
export const factoryBaleImportBatches = pgTable(
  "factory_bale_import_batches",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    fileName: text("file_name").notNull(),
    baleCount: integer("bale_count").notNull().default(0),
    errorCount: integer("error_count").notNull().default(0),
    totalWeightKg: decimal("total_weight_kg", { precision: 15, scale: 3 }).notNull().default("0"),
    importedByUserId: varchar("imported_by_user_id", { length: 100 }),
    importedByName: text("imported_by_name"),
    notes: text("notes"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    companyIdx: index("factory_bale_import_batches_company_idx").on(t.companyId),
  })
);

export const insertFactoryBaleImportBatchSchema = createInsertSchema(factoryBaleImportBatches).omit({
  id: true,
  createdAt: true,
});

export type InsertFactoryBaleImportBatch = z.infer<typeof insertFactoryBaleImportBatchSchema>;
export type FactoryBaleImportBatch = typeof factoryBaleImportBatches.$inferSelect;

export { factoryContainerCommissions, factoryDutyAuditLog } from "./raw-stock-commissions";
export type { FactoryContainerCommission, FactoryDutyAuditLog } from "./raw-stock-commissions";
