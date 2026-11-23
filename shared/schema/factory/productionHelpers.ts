// Extracted from ./production.ts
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
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";
import { locations } from "../common";
import { customers } from "../erp";
import { containers } from "../containers";
import { isNonNegativeNumeric, isPositiveNumeric } from "../../numericString";

// ─── Bales ───────────────────────────────────────────────────────────────────
export const bales = pgTable(
  "bales",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    containerId: integer("container_id").references(() => containers.id, { onDelete: "restrict" }),
    barcode: varchar("barcode", { length: 100 }).notNull(),
    category: text("category").notNull(),
    grade: text("grade").notNull(),
    origin: text("origin").notNull(),
    weight: decimal("weight", { precision: 10, scale: 3 }).notNull(),
    datePressed: date("date_pressed").notNull(),
    price: decimal("price", { precision: 12, scale: 2 }),
    currency: varchar("currency", { length: 3 }).default("USD"),
    customerId: integer("customer_id").references(() => customers.id, { onDelete: "restrict" }),
    soldDate: timestamp("sold_date"),
    status: text("status").notNull().default("AVAILABLE"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    uniqueCompanyBarcode: uniqueIndex("bales_company_barcode_unique").on(t.companyId, t.barcode),
  })
);

export const insertBaleSchema = createInsertSchema(bales)
  .omit({
    id: true,
    createdAt: true,
  })
  .extend({
    companyId: z.number().min(1, "Company is required"),
    containerId: z.number().optional(),
    barcode: z.string().min(1, "Barcode is required"),
    category: z.string().min(1, "Category is required"),
    grade: z.enum(["A", "B", "C"]),
    origin: z.enum(["EU", "AUS", "USA"]),
    weight: z.string().refine(isPositiveNumeric, "Weight must be positive"),
    datePressed: z.string().min(1, "Date pressed is required"),
    price: z.string().optional(),
    currency: z.string().length(3).optional(),
    status: z.enum(["AVAILABLE", "HOLD", "SOLD"]).optional(),
  });

// ─── Pending Barcodes ─────────────────────────────────────────────────────────
export const pendingBarcodes = pgTable(
  "pending_barcodes",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    barcode: varchar("barcode", { length: 100 }).notNull(),
    category: text("category"),
    grade: text("grade"),
    origin: text("origin"),
    printed: boolean("printed").notNull().default(false),
    used: boolean("used").notNull().default(false),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    uniqueCompanyPendingBarcode: uniqueIndex("pending_barcodes_company_barcode_unique").on(t.companyId, t.barcode),
  })
);

// ─── Production Raw Stock ─────────────────────────────────────────────────────
export const productionRawStock = pgTable(
  "production_raw_stock",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    containerId: integer("container_id")
      .notNull()
      .references(() => containers.id, { onDelete: "restrict" }),
    receivedKg: decimal("received_kg", { precision: 15, scale: 3 }).notNull().default("0"),
    usedKg: decimal("used_kg", { precision: 15, scale: 3 }).notNull().default("0"),
    costPerKg: decimal("cost_per_kg", { precision: 20, scale: 4 }).notNull().default("0"),
    offloadedAt: timestamp("offloaded_at").notNull().defaultNow(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    uniqueCompanyContainer: uniqueIndex("production_raw_stock_company_container_unique").on(t.companyId, t.containerId),
  })
);

// ─── Mix Batches ──────────────────────────────────────────────────────────────
export const mixBatches = pgTable(
  "mix_batches",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    batchCode: varchar("batch_code", { length: 50 }).notNull(),
    name: text("name"),
    totalWeightKg: decimal("total_weight_kg", { precision: 15, scale: 3 }).notNull(),
    usedKg: decimal("used_kg", { precision: 15, scale: 3 }).notNull().default("0"),
    costPerKg: decimal("cost_per_kg", { precision: 20, scale: 4 }).notNull(),
    totalCost: decimal("total_cost", { precision: 20, scale: 2 }).notNull(),
    notes: text("notes"),
    status: text("status").notNull().default("ACTIVE"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    companyIdx: index("mix_batches_company_idx").on(t.companyId),
  })
);

export const insertMixBatchSchema = createInsertSchema(mixBatches)
  .omit({
    id: true,
    createdAt: true,
    updatedAt: true,
  })
  .extend({
    companyId: z.number().min(1, "Company is required"),
    batchCode: z.string().optional(),
    name: z.string().optional(),
    totalWeightKg: z.string().refine(isPositiveNumeric, "Total weight must be positive"),
    totalCost: z.string().refine(isNonNegativeNumeric, "Total cost must be non-negative"),
    costPerKg: z.string().refine(isNonNegativeNumeric, "Cost per kg must be non-negative"),
    usedKg: z.string().optional(),
    status: z.enum(["ACTIVE", "COMPLETED"]).optional(),
  });

// ─── Bale Products ────────────────────────────────────────────────────────────
export const baleProducts = pgTable(
  "bale_products",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    code: varchar("code", { length: 50 }).notNull(),
    articleCode: varchar("article_code", { length: 50 }).default(""),
    name: text("name").notNull(),
    description: text("description"),
    weightPerBaleKg: decimal("weight_per_bale_kg", { precision: 10, scale: 2 }),
    categoryId: integer("category_id"),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    uniqueCompanyCode: uniqueIndex("bale_products_company_code_unique").on(t.companyId, t.code),
    uniqueCompanyArticleCode: uniqueIndex("bale_products_company_article_code_unique").on(t.companyId, t.articleCode),
  })
);

// ─── Pressing Batches ─────────────────────────────────────────────────────────
export const pressingBatches = pgTable(
  "pressing_batches",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    mixBatchId: integer("mix_batch_id"),
    productId: integer("product_id"),
    expectedCount: integer("expected_count").notNull(),
    status: text("status").notNull().default("PENDING"),
    // users.id is a varchar, and startup migration 002 converts this column to
    // character varying. Declaring it as integer made `drizzle-kit push` fail
    // against any database where that migration had already run.
    createdBy: varchar("created_by"),
    finalizedAt: timestamp("finalized_at"),
    finalizedLocationId: integer("finalized_location_id").references(() => locations.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    companyIdx: index("pressing_batches_company_idx").on(t.companyId),
  })
);

// ─── Bale Transfers ───────────────────────────────────────────────────────────
export const baleTransfers = pgTable(
  "bale_transfers",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    sourceLocationId: integer("source_location_id")
      .notNull()
      .references(() => locations.id, { onDelete: "restrict" }),
    destinationLocationId: integer("destination_location_id")
      .notNull()
      .references(() => locations.id, { onDelete: "restrict" }),
    transferDate: date("transfer_date").notNull(),
    notes: text("notes"),
    createdBy: varchar("created_by").notNull(),
    updatedBy: varchar("updated_by"),
    status: text("status").notNull().default("PENDING"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    companyIdx: index("bale_transfers_company_idx").on(t.companyId),
  })
);
