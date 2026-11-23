import {
  boolean,
  date,
  decimal,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
  unique,
  varchar,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";
import { locations } from "./common";
import { customerOrders } from "./factoryBase";
import { isNonNegativeNumeric, isPositiveNumeric } from "../numericString";
import {
  factoryBaleProducts,
  insertFactoryBaleProductSchema,
  customerProformaLines,
  customerOrderLines,
  customerOrderBales,
  customerOrderExpectedLines,
  factoryPosSaleItems,
  factoryInvoiceLoadingBales,
  customerDispatchBaleScans,
} from "./factoryBilingualTablesHelpers";
export {
  factoryBaleProducts,
  insertFactoryBaleProductSchema,
  customerProformaLines,
  customerOrderLines,
  customerOrderBales,
  customerOrderExpectedLines,
  factoryPosSaleItems,
  factoryInvoiceLoadingBales,
  customerDispatchBaleScans,
} from "./factoryBilingualTablesHelpers";

// This module owns the bilingual replacements for tables that persist Factory
// catalog names. shared/schema/factory.ts explicitly re-exports these definitions
// over the legacy English-only declarations in factoryBase.ts.

export const factoryCategories = pgTable(
  "factory_categories",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    name: varchar("name", { length: 100 }).notNull(),
    nameAr: varchar("name_ar", { length: 100 }),
    isActive: boolean("is_active").notNull().default(true),
    deletedAt: timestamp("deleted_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    uniqueCompanyName: uniqueIndex("factory_categories_company_name_unique").on(t.companyId, t.name),
  })
);

export const insertFactoryCategorySchema = createInsertSchema(factoryCategories)
  .omit({
    id: true,
    createdAt: true,
    updatedAt: true,
    deletedAt: true,
  })
  .extend({
    companyId: z.number().min(1, "Company is required"),
    name: z.string().min(1, "Category name is required"),
    nameAr: z.string().optional().nullable(),
    isActive: z.boolean().optional(),
  });

export type InsertFactoryCategory = z.infer<typeof insertFactoryCategorySchema>;
export type FactoryCategory = typeof factoryCategories.$inferSelect;

export type InsertFactoryBaleProduct = z.infer<typeof insertFactoryBaleProductSchema>;
export type FactoryBaleProduct = typeof factoryBaleProducts.$inferSelect;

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

export const insertCustomerProformaLineSchema = createInsertSchema(customerProformaLines)
  .omit({
    id: true,
    createdAt: true,
  })
  .extend({
    proformaId: z.number().min(1, "Proforma is required"),
    articleCode: z.string().min(1, "Article code is required"),
    productName: z.string().min(1, "Product name is required"),
    productNameAr: z.string().optional().nullable(),
    quantity: z.number().int().min(1, "Quantity must be at least 1"),
    pricePerBale: z.string().refine(isNonNegativeNumeric, {
      message: "Price must be non-negative",
    }),
    pricingMode: z.enum(["per_bale", "per_kg"]).optional().default("per_bale"),
    pricePerKg: z.string().optional().nullable(),
  });

export type InsertCustomerProformaLine = z.infer<typeof insertCustomerProformaLineSchema>;
export type CustomerProformaLine = typeof customerProformaLines.$inferSelect;

export type CustomerOrderLine = typeof customerOrderLines.$inferSelect;

export type CustomerOrderBale = typeof customerOrderBales.$inferSelect;

export const customerOrderBalesHistory = pgTable("customer_order_bales_history", {
  id: serial("id").primaryKey(),
  originalId: integer("original_id").notNull(),
  orderId: integer("order_id").notNull(),
  baleId: integer("bale_id").notNull(),
  baleReference: varchar("bale_reference", { length: 100 }).notNull(),
  locationId: integer("location_id").notNull(),
  weight: decimal("weight", { precision: 15, scale: 3 }).notNull(),
  articleCode: varchar("article_code", { length: 50 }),
  baleName: text("bale_name"),
  baleNameAr: text("bale_name_ar"),
  priceUsed: decimal("price_used", { precision: 20, scale: 2 }).notNull(),
  scannedBy: text("scanned_by"),
  cancelledAt: timestamp("cancelled_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertCustomerOrderExpectedLineSchema = createInsertSchema(customerOrderExpectedLines).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertCustomerOrderExpectedLine = z.infer<typeof insertCustomerOrderExpectedLineSchema>;
export type CustomerOrderExpectedLine = typeof customerOrderExpectedLines.$inferSelect;

export const insertFactoryPosSaleItemSchema = createInsertSchema(factoryPosSaleItems).omit({ id: true });
export type InsertFactoryPosSaleItem = z.infer<typeof insertFactoryPosSaleItemSchema>;
export type FactoryPosSaleItem = typeof factoryPosSaleItems.$inferSelect;

export const customerOrderBaleRemovals = pgTable("customer_order_bale_removals", {
  id: serial("id").primaryKey(),
  orderId: integer("order_id")
    .notNull()
    .references(() => customerOrders.id, { onDelete: "cascade" }),
  baleId: integer("bale_id").notNull(),
  referenceNumber: varchar("reference_number", { length: 100 }).notNull(),
  articleCode: varchar("article_code", { length: 50 }),
  productName: text("product_name"),
  productNameAr: text("product_name_ar"),
  weightKg: decimal("weight_kg", { precision: 15, scale: 3 }),
  removedByUserId: varchar("removed_by_user_id"),
  removedByUsername: varchar("removed_by_username"),
  removedAt: timestamp("removed_at").notNull().defaultNow(),
});

export type CustomerOrderBaleRemoval = typeof customerOrderBaleRemovals.$inferSelect;

export const factoryV3LoadBales = pgTable("factory_v3_load_bales", {
  id: serial("id").primaryKey(),
  loadId: integer("load_id").notNull(),
  baleId: integer("bale_id")
    .notNull()
    .references(() => factoryBales.id, { onDelete: "cascade" }),
  baleReference: varchar("bale_reference", { length: 100 }).notNull(),
  articleCode: varchar("article_code", { length: 50 }),
  productName: text("product_name"),
  productNameAr: text("product_name_ar"),
  weightKg: decimal("weight_kg", { precision: 15, scale: 3 }).notNull().default("0"),
  phase: text("phase").notNull().default("scanned"),
  addedBy: varchar("added_by"),
  addedByName: text("added_by_name"),
  addedAt: timestamp("added_at").notNull().defaultNow(),
  removedBy: varchar("removed_by"),
  removedByName: text("removed_by_name"),
  removedAt: timestamp("removed_at"),
  notes: text("notes"),
});

export const insertFactoryV3LoadBaleSchema = createInsertSchema(factoryV3LoadBales).omit({
  id: true,
  addedAt: true,
  removedAt: true,
});

export type FactoryV3LoadBale = typeof factoryV3LoadBales.$inferSelect;
export type InsertFactoryV3LoadBale = z.infer<typeof insertFactoryV3LoadBaleSchema>;

export const insertFactoryInvoiceLoadingBaleSchema = createInsertSchema(factoryInvoiceLoadingBales).omit({
  id: true,
  scannedAt: true,
  createdAt: true,
});

export type FactoryInvoiceLoadingBale = typeof factoryInvoiceLoadingBales.$inferSelect;
export type InsertFactoryInvoiceLoadingBale = z.infer<typeof insertFactoryInvoiceLoadingBaleSchema>;

export type CustomerDispatchBaleScan = typeof customerDispatchBaleScans.$inferSelect;

export { baleRecodeItems, insertBaleRecodeItemSchema } from "./factoryBaleRecodeItems";
export type { InsertBaleRecodeItem, BaleRecodeItem } from "./factoryBaleRecodeItems";
