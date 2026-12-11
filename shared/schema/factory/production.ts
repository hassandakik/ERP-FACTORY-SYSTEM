import { pgTable, text, varchar, serial, integer, decimal, boolean, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";
import { companies, locations } from "../common";
import { containers } from "../containers";
import { isNonNegativeNumeric, isPositiveNumeric } from "../../numericString";
import {
  bales,
  insertBaleSchema,
  pendingBarcodes,
  productionRawStock,
  mixBatches,
  insertMixBatchSchema,
  baleProducts,
  pressingBatches,
  baleTransfers,
} from "./productionHelpers";
export {
  bales,
  insertBaleSchema,
  pendingBarcodes,
  productionRawStock,
  mixBatches,
  insertMixBatchSchema,
  baleProducts,
  pressingBatches,
  baleTransfers,
} from "./productionHelpers";

export type InsertBale = z.infer<typeof insertBaleSchema>;
export type Bale = typeof bales.$inferSelect;

export const insertPendingBarcodeSchema = createInsertSchema(pendingBarcodes).omit({
  id: true,
  createdAt: true,
});

export type InsertPendingBarcode = z.infer<typeof insertPendingBarcodeSchema>;
export type PendingBarcode = typeof pendingBarcodes.$inferSelect;

export const insertProductionRawStockSchema = createInsertSchema(productionRawStock)
  .omit({
    id: true,
    createdAt: true,
  })
  .extend({
    companyId: z.number().min(1, "Company is required"),
    containerId: z.number().min(1, "Container is required"),
    receivedKg: z.string().refine(isPositiveNumeric, "Received kg must be positive"),
    usedKg: z.string().optional(),
    costPerKg: z.string().refine(isNonNegativeNumeric, "Cost per kg must be non-negative"),
  });

export type InsertProductionRawStock = z.infer<typeof insertProductionRawStockSchema>;
export type ProductionRawStock = typeof productionRawStock.$inferSelect;

export type InsertMixBatch = z.infer<typeof insertMixBatchSchema>;
export type MixBatch = typeof mixBatches.$inferSelect;

// ─── Mix Batch Sources ────────────────────────────────────────────────────────
export const mixBatchSources = pgTable("mix_batch_sources", {
  id: serial("id").primaryKey(),
  mixBatchId: integer("mix_batch_id").notNull(),
  containerId: integer("container_id").references(() => containers.id, { onDelete: "restrict" }),
  sourceBatchId: integer("source_batch_id"),
  weightKg: decimal("weight_kg", { precision: 15, scale: 3 }).notNull(),
  costPerKg: decimal("cost_per_kg", { precision: 20, scale: 2 }).notNull(),
  totalCost: decimal("total_cost", { precision: 20, scale: 2 }).notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const insertMixBatchSourceSchema = createInsertSchema(mixBatchSources)
  .omit({
    id: true,
    createdAt: true,
  })
  .extend({
    mixBatchId: z.number().min(1, "Mix batch is required"),
    containerId: z.number().optional().nullable(),
    sourceBatchId: z.number().optional().nullable(),
    weightKg: z.string().refine(isPositiveNumeric, "Weight must be positive"),
    costPerKg: z.string().refine(isNonNegativeNumeric, "Cost per kg must be non-negative"),
    totalCost: z.string().refine(isNonNegativeNumeric, "Total cost must be non-negative"),
  });

export type InsertMixBatchSource = z.infer<typeof insertMixBatchSourceSchema>;
export type MixBatchSource = typeof mixBatchSources.$inferSelect;

// ─── Bale Product Categories ──────────────────────────────────────────────────
export const baleProductCategories = pgTable(
  "bale_product_categories",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    name: varchar("name", { length: 100 }).notNull(),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    uniqueCompanyName: uniqueIndex("bale_product_categories_company_name_unique").on(t.companyId, t.name),
  })
);

export const insertBaleProductCategorySchema = createInsertSchema(baleProductCategories)
  .omit({
    id: true,
    createdAt: true,
    updatedAt: true,
  })
  .extend({
    companyId: z.number().min(1, "Company is required"),
    name: z.string().min(1, "Category name is required"),
    isActive: z.boolean().optional(),
  });

export type InsertBaleProductCategory = z.infer<typeof insertBaleProductCategorySchema>;
export type BaleProductCategory = typeof baleProductCategories.$inferSelect;

export const insertBaleProductSchema = createInsertSchema(baleProducts)
  .omit({
    id: true,
    createdAt: true,
    updatedAt: true,
  })
  .extend({
    companyId: z.number().min(1, "Company is required"),
    code: z.string().optional(),
    articleCode: z.string().min(1, "Article code is required"),
    name: z.string().min(1, "Product name is required"),
    description: z.string().optional(),
    weightPerBaleKg: z.string().optional(),
    categoryId: z.number().optional().nullable(),
    active: z.boolean().optional(),
  });

export type InsertBaleProduct = z.infer<typeof insertBaleProductSchema>;
export type BaleProduct = typeof baleProducts.$inferSelect;

// ─── Bale Sequences ───────────────────────────────────────────────────────────
export const baleSequences = pgTable(
  "bale_sequences",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id")
      .notNull()
      .references(() => companies.id),
    nextNumber: integer("next_number").notNull().default(1),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    uniqueCompanyId: uniqueIndex("bale_sequences_company_unique").on(t.companyId),
  })
);

export type BaleSequence = typeof baleSequences.$inferSelect;

export const insertPressingBatchSchema = createInsertSchema(pressingBatches).omit({
  id: true,
  createdAt: true,
});

export type InsertPressingBatch = z.infer<typeof insertPressingBatchSchema>;
export type PressingBatch = typeof pressingBatches.$inferSelect;

// ─── Production Bales ─────────────────────────────────────────────────────────
export const productionBales = pgTable(
  "production_bales",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    mixBatchId: integer("mix_batch_id"),
    productId: integer("product_id"),
    locationId: integer("location_id").references(() => locations.id, { onDelete: "restrict" }),
    pressingBatchId: integer("pressing_batch_id"),
    baleCode: varchar("bale_code", { length: 50 }).notNull(),
    barcodeValue: varchar("barcode_value", { length: 100 }).notNull(),
    category: text("category"),
    grade: text("grade"),
    quantity: integer("quantity").notNull().default(1),
    weightKg: decimal("weight_kg", { precision: 15, scale: 3 }).notNull(),
    costPerKg: decimal("cost_per_kg", { precision: 20, scale: 2 }).notNull(),
    totalCost: decimal("total_cost", { precision: 20, scale: 2 }).notNull(),
    warehouseLocation: text("warehouse_location"),
    status: text("status").notNull().default("PENDING"),
    pressedAt: timestamp("pressed_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    uniqueCompanyBarcodeValue: uniqueIndex("production_bales_company_barcode_unique").on(t.companyId, t.barcodeValue),
  })
);

export const insertProductionBaleSchema = createInsertSchema(productionBales)
  .omit({
    id: true,
    createdAt: true,
    updatedAt: true,
  })
  .extend({
    companyId: z.number().min(1, "Company is required"),
    mixBatchId: z.number().optional(),
    productId: z.number().optional(),
    baleCode: z.string().min(1, "Bale code is required"),
    barcodeValue: z.string().min(1, "Barcode value is required"),
    category: z.string().optional(),
    grade: z.string().optional(),
    weightKg: z.string().refine(isPositiveNumeric, "Weight must be positive"),
    costPerKg: z.string().refine(isNonNegativeNumeric, "Cost per kg must be non-negative"),
    totalCost: z.string().refine(isNonNegativeNumeric, "Total cost must be non-negative"),
    warehouseLocation: z.string().optional(),
    status: z.enum(["PENDING", "LABEL_PRINTED", "PRESSED", "IN_STOCK", "RESERVED", "SOLD"]).optional(),
    pressedAt: z.string().optional(),
  });

export type InsertProductionBale = z.infer<typeof insertProductionBaleSchema>;
export type ProductionBale = typeof productionBales.$inferSelect;

export const insertBaleTransferSchema = createInsertSchema(baleTransfers)
  .omit({
    id: true,
    createdAt: true,
    updatedAt: true,
  })
  .extend({
    companyId: z.number().min(1, "Company is required"),
    sourceLocationId: z.number().min(1, "Source location is required"),
    destinationLocationId: z.number().min(1, "Destination location is required"),
    transferDate: z.string().min(1, "Transfer date is required"),
    notes: z.string().optional(),
    createdBy: z.string().min(1, "Creator is required"),
    updatedBy: z.string().optional(),
    status: z.enum(["PENDING", "COMPLETED"]).optional(),
  });

export type InsertBaleTransfer = z.infer<typeof insertBaleTransferSchema>;
export type BaleTransfer = typeof baleTransfers.$inferSelect;

// ─── Bale Transfer Items ──────────────────────────────────────────────────────
export const baleTransferItems = pgTable("bale_transfer_items", {
  id: serial("id").primaryKey(),
  transferId: integer("transfer_id").notNull(),
  productionBaleId: integer("production_bale_id").notNull(),
  quantity: integer("quantity").notNull().default(1),
  weightKg: decimal("weight_kg", { precision: 15, scale: 3 }).notNull(),
  costPerKg: decimal("cost_per_kg", { precision: 20, scale: 2 }).notNull(),
  totalCost: decimal("total_cost", { precision: 20, scale: 2 }).notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const insertBaleTransferItemSchema = createInsertSchema(baleTransferItems)
  .omit({
    id: true,
    createdAt: true,
  })
  .extend({
    transferId: z.number().min(1, "Transfer is required"),
    productionBaleId: z.number().min(1, "Bale is required"),
    quantity: z.number().min(1, "Quantity must be at least 1"),
    weightKg: z.string().refine(isPositiveNumeric, "Weight must be positive"),
    costPerKg: z.string().refine(isNonNegativeNumeric, "Cost per kg must be non-negative"),
    totalCost: z.string().refine(isNonNegativeNumeric, "Total cost must be non-negative"),
  });

export type InsertBaleTransferItem = z.infer<typeof insertBaleTransferItemSchema>;
export type BaleTransferItem = typeof baleTransferItems.$inferSelect;
