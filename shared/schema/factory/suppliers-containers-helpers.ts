// Extracted from ./suppliers-containers.ts
import {
  pgTable,
  text,
  varchar,
  serial,
  integer,
  decimal,
  boolean,
  timestamp,
  uniqueIndex,
  index,
  jsonb,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

// ─── Factory Supplier Categories ──────────────────────────────────────────────
export const factorySupplierCategories = pgTable(
  "factory_supplier_categories",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    name: varchar("name", { length: 200 }).notNull(),
    displayOrder: integer("display_order").notNull().default(0),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    uniqueCompanyName: uniqueIndex("factory_supplier_categories_company_name_unique").on(t.companyId, t.name),
  })
);

export const insertFactorySupplierCategorySchema = createInsertSchema(factorySupplierCategories)
  .omit({
    id: true,
    createdAt: true,
    updatedAt: true,
  })
  .extend({
    companyId: z.number().min(1, "Company is required"),
    name: z.string().min(1, "Category name is required"),
    displayOrder: z.number().optional(),
  });

// ─── Factory Suppliers ────────────────────────────────────────────────────────
export const factorySuppliers = pgTable(
  "factory_suppliers",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    name: varchar("name", { length: 200 }).notNull(),
    contactPerson: text("contact_person"),
    phone: varchar("phone", { length: 50 }),
    email: varchar("email", { length: 200 }),
    address: text("address"),
    notes: text("notes"),
    openingBalance: decimal("opening_balance", { precision: 20, scale: 4 }).notNull().default("0"),
    linkedSupplierId: integer("linked_supplier_id"),
    parentId: integer("parent_id"),
    supplierCategoryId: integer("supplier_category_id"),
    isActive: boolean("is_active").notNull().default(true),
    isBroker: boolean("is_broker").notNull().default(false),
    // Authoritative, persisted locked raw-material cost/kg (USD) for this supplier.
    // Must only change when a new container is offloaded for this supplier (moving
    // average using pre-offload remaining kg) or an explicit landed-cost correction —
    // never from mix batches, adjustments, or any other quantity-only movement.
    // Null means "not yet established" (no offload/OB/ADD has ever set it).
    currentRawMaterialCostPerKgUsd: decimal("current_raw_material_cost_per_kg_usd", { precision: 20, scale: 8 }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    uniqueCompanyName: uniqueIndex("factory_suppliers_company_name_unique").on(t.companyId, t.name),
  })
);

export const insertFactorySupplierSchema = createInsertSchema(factorySuppliers)
  .omit({
    id: true,
    createdAt: true,
    updatedAt: true,
  })
  .extend({
    companyId: z.number().min(1, "Company is required"),
    name: z.string().min(1, "Supplier name is required"),
    contactPerson: z.string().optional().nullable(),
    phone: z.string().optional().nullable(),
    email: z.string().optional().nullable(),
    address: z.string().optional().nullable(),
    notes: z.string().optional().nullable(),
    openingBalance: z.string().optional(),
    linkedSupplierId: z.number().optional().nullable(),
    parentId: z.number().optional().nullable(),
    supplierCategoryId: z.number().optional().nullable(),
    isActive: z.boolean().optional(),
    isBroker: z.boolean().optional(),
  });

// ─── Factory Categories ───────────────────────────────────────────────────────
export const factoryCategories = pgTable(
  "factory_categories",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    name: varchar("name", { length: 100 }).notNull(),
    nameAr: varchar("name_ar", { length: 100 }),
    nameFr: varchar("name_fr", { length: 100 }),
    isActive: boolean("is_active").notNull().default(true),
    deletedAt: timestamp("deleted_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => ({
    uniqueCompanyName: uniqueIndex("factory_categories_company_name_unique").on(table.companyId, table.name),
  })
);

export const insertFactoryCategorySchema = createInsertSchema(factoryCategories)
  .omit({ id: true, createdAt: true, updatedAt: true, deletedAt: true })
  .extend({
    companyId: z.number().min(1, "Company is required"),
    name: z.string().min(1, "Category name is required"),
    nameAr: z.string().optional().nullable(),
    nameFr: z.string().optional().nullable(),
    isActive: z.boolean().optional(),
  });

// ─── Factory Bale Products ────────────────────────────────────────────────────
export const factoryBaleProducts = pgTable(
  "factory_bale_products",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    code: varchar("code", { length: 50 }).notNull(),
    articleCode: varchar("article_code", { length: 50 }),
    name: text("name").notNull(),
    nameAr: text("name_ar"),
    nameFr: text("name_fr"),
    description: text("description"),
    descriptionAr: text("description_ar"),
    descriptionFr: text("description_fr"),
    weightPerBaleKg: decimal("weight_per_bale_kg", { precision: 10, scale: 2 }),
    categoryId: integer("category_id"),
    source: text("source"),
    sellingPrice: decimal("selling_price", { precision: 20, scale: 2 }).default("0"),
    productionPrice: decimal("production_price", { precision: 20, scale: 2 }).default("0"),
    labelDesignColor: varchar("label_design_color", { length: 20 }),
    active: boolean("active").notNull().default(true),
    deletedAt: timestamp("deleted_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => ({
    uniqueCompanyCode: uniqueIndex("factory_bale_products_company_code_unique").on(table.companyId, table.code),
    uniqueCompanyArticleCode: uniqueIndex("factory_bale_products_company_article_code_unique").on(
      table.companyId,
      table.articleCode
    ),
    normalizedCompanyArticleCode: index("factory_bale_products_company_article_code_normalized_idx").using(
      "btree",
      table.companyId,
      sql`upper(btrim(${table.articleCode}))`
    ),
  })
);

export const insertFactoryBaleProductSchema = createInsertSchema(factoryBaleProducts)
  .omit({ id: true, createdAt: true, updatedAt: true, deletedAt: true })
  .extend({
    companyId: z.number().min(1, "Company is required"),
    code: z.string().optional(),
    articleCode: z.string().optional().nullable(),
    name: z.string().min(1, "Product name is required"),
    nameAr: z.string().optional().nullable(),
    nameFr: z.string().optional().nullable(),
    description: z.string().optional().nullable(),
    descriptionAr: z.string().optional().nullable(),
    descriptionFr: z.string().optional().nullable(),
    weightPerBaleKg: z.string().optional().nullable(),
    sellingPrice: z.string().optional().nullable(),
    productionPrice: z.string().optional().nullable(),
    categoryId: z.number().optional().nullable(),
    source: z.string().optional().nullable(),
    labelDesignColor: z.string().optional().nullable(),
    active: z.boolean().optional(),
  });

// ─── Factory Container Tracking Events ───────────────────────────────────────
export const factoryContainerTrackingEvents = pgTable(
  "factory_container_tracking_events",
  {
    id: serial("id").primaryKey(),
    containerId: integer("container_id").notNull(),
    provider: text("provider").notNull().default("parcelsapp"),
    eventTime: timestamp("event_time", { withTimezone: true }),
    eventStatus: text("event_status"),
    eventLocation: text("event_location"),
    eventDescription: text("event_description"),
    rawEventJson: jsonb("raw_event_json"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    dedupUnique: uniqueIndex("fcte_dedup_unique").on(t.containerId, t.eventTime, t.eventStatus),
  })
);

// ─── Factory Container Tracking Checks ───────────────────────────────────────
export const factoryContainerTrackingChecks = pgTable("factory_container_tracking_checks", {
  id: serial("id").primaryKey(),
  containerId: integer("container_id").notNull(),
  provider: text("provider").notNull().default("parcelsapp"),
  status: text("status").notNull(),
  checkedAt: timestamp("checked_at").notNull(),
  errorMessage: text("error_message"),
  rawResponseJson: jsonb("raw_response_json"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});
