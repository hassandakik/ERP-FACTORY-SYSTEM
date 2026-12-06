// Extracted from ./factoryBilingualTables.ts
import { sql } from "drizzle-orm";
import {
  boolean,
  decimal,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";
import { locations } from "./common";
import { customerOrders, customerProformas } from "./factoryBase";

export const factoryBaleProducts = pgTable(
  "factory_bale_products",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    code: varchar("code", { length: 50 }).notNull(),
    articleCode: varchar("article_code", { length: 50 }),
    name: text("name").notNull(),
    nameAr: text("name_ar"),
    description: text("description"),
    descriptionAr: text("description_ar"),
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
  (t) => ({
    uniqueCompanyCode: uniqueIndex("factory_bale_products_company_code_unique").on(t.companyId, t.code),
    masterBaleScopeUnique: uniqueIndex("factory_bale_products_master_scope_uidx").on(t.companyId, t.id),
    uniqueCompanyArticleCode: uniqueIndex("factory_bale_products_company_article_code_unique").on(
      t.companyId,
      t.articleCode
    ),
    normalizedCompanyArticleCode: index("factory_bale_products_company_article_code_normalized_idx").using(
      "btree",
      t.companyId,
      sql`upper(btrim(${t.articleCode}))`
    ),
  })
);

export const insertFactoryBaleProductSchema = createInsertSchema(factoryBaleProducts)
  .omit({
    id: true,
    createdAt: true,
    updatedAt: true,
    deletedAt: true,
  })
  .extend({
    companyId: z.number().min(1, "Company is required"),
    code: z.string().optional(),
    articleCode: z.string().optional().nullable(),
    name: z.string().min(1, "Product name is required"),
    nameAr: z.string().optional().nullable(),
    description: z.string().optional().nullable(),
    descriptionAr: z.string().optional().nullable(),
    weightPerBaleKg: z.string().optional().nullable(),
    sellingPrice: z.string().optional().nullable(),
    productionPrice: z.string().optional().nullable(),
    categoryId: z.number().optional().nullable(),
    source: z.string().optional().nullable(),
    labelDesignColor: z.string().optional().nullable(),
    active: z.boolean().optional(),
  });

export const customerProformaLines = pgTable(
  "customer_proforma_lines",
  {
    id: serial("id").primaryKey(),
    proformaId: integer("proforma_id")
      .notNull()
      .references(() => customerProformas.id, { onDelete: "cascade" }),
    articleCode: varchar("article_code", { length: 50 }).notNull(),
    productName: text("product_name").notNull(),
    productNameAr: text("product_name_ar"),
    quantity: integer("quantity").notNull().default(0),
    pricePerBale: decimal("price_per_bale", { precision: 20, scale: 2 }).notNull(),
    productionPricePerBale: decimal("production_price_per_bale", { precision: 20, scale: 2 }).notNull().default("0"),
    priceFixed: boolean("price_fixed").notNull().default(false),
    pricingMode: text("pricing_mode").notNull().default("per_bale"),
    pricePerKg: decimal("price_per_kg", { precision: 20, scale: 6 }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    proformaIdx: index("customer_proforma_lines_proforma_idx").on(t.proformaId),
  })
);

export const customerOrderLines = pgTable(
  "customer_order_lines",
  {
    id: serial("id").primaryKey(),
    orderId: integer("order_id")
      .notNull()
      .references(() => customerOrders.id, { onDelete: "cascade" }),
    articleCode: varchar("article_code", { length: 50 }).notNull(),
    baleName: text("bale_name").notNull(),
    baleNameAr: text("bale_name_ar"),
    qty: integer("qty").notNull().default(1),
    weightPerBale: decimal("weight_per_bale", { precision: 15, scale: 3 }).notNull(),
    totalWeight: decimal("total_weight", { precision: 15, scale: 3 }).notNull(),
    pricePerBale: decimal("price_per_bale", { precision: 20, scale: 2 }).notNull(),
    totalPrice: decimal("total_price", { precision: 20, scale: 2 }).notNull(),
    pricingMode: text("pricing_mode").notNull().default("per_bale"),
    pricePerKg: decimal("price_per_kg", { precision: 20, scale: 6 }),
  },
  (t) => ({
    orderIdx: index("customer_order_lines_order_idx").on(t.orderId),
  })
);

export const customerOrderBales = pgTable(
  "customer_order_bales",
  {
    id: serial("id").primaryKey(),
    orderId: integer("order_id")
      .notNull()
      .references(() => customerOrders.id, { onDelete: "cascade" }),
    baleId: integer("bale_id").notNull(),
    baleReference: varchar("bale_reference", { length: 100 }).notNull(),
    locationId: integer("location_id")
      .notNull()
      .references(() => locations.id, { onDelete: "restrict" }),
    weight: decimal("weight", { precision: 15, scale: 3 }).notNull(),
    articleCode: varchar("article_code", { length: 50 }),
    baleName: text("bale_name"),
    baleNameAr: text("bale_name_ar"),
    priceUsed: decimal("price_used", { precision: 20, scale: 2 }).notNull(),
    scannedBy: text("scanned_by"),
  },
  (t) => ({
    orderIdx: index("customer_order_bales_order_idx").on(t.orderId),
    baleIdx: index("customer_order_bales_bale_idx").on(t.baleId),
  })
);

export const customerOrderExpectedLines = pgTable(
  "customer_order_expected_lines",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    orderId: integer("order_id")
      .notNull()
      .references(() => customerOrders.id, { onDelete: "cascade" }),
    proformaId: integer("proforma_id"),
    proformaLineId: integer("proforma_line_id"),
    articleCode: varchar("article_code", { length: 50 }).notNull(),
    productName: text("product_name"),
    productNameAr: text("product_name_ar"),
    expectedQty: integer("expected_qty").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    orderIdx: index("coel_order_idx").on(t.orderId),
    companyIdx: index("coel_company_idx").on(t.companyId),
    orderArticleUnique: uniqueIndex("coel_order_article_unique").on(t.orderId, t.articleCode),
  })
);

export const factoryPosSaleItems = pgTable(
  "factory_pos_sale_items",
  {
    id: serial("id").primaryKey(),
    saleId: integer("sale_id").notNull(),
    companyId: integer("company_id").notNull(),
    productId: integer("product_id"),
    productName: text("product_name").notNull(),
    productNameAr: text("product_name_ar"),
    articleCode: text("article_code"),
    refSacReference: text("ref_sac_reference"),
    refSacWeightKg: decimal("ref_sac_weight_kg", { precision: 15, scale: 3 }),
    quantity: integer("quantity").notNull().default(1),
    unitPrice: decimal("unit_price", { precision: 20, scale: 2 }).notNull().default("0"),
    totalAmount: decimal("total_amount", { precision: 20, scale: 2 }).notNull().default("0"),
    currencyCode: varchar("currency_code", { length: 10 }).notNull().default("USD"),
  },
  (t) => ({
    companyIdx: index("factory_pos_sale_items_company_idx").on(t.companyId),
    refSacUnique: uniqueIndex("factory_pos_sale_items_ref_sac_uidx").on(t.companyId, t.saleId, t.refSacReference).where(sql`${t.refSacReference} IS NOT NULL`),
  })
);

export const factoryInvoiceLoadingBales = pgTable(
  "factory_invoice_loading_bales",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    sessionId: integer("session_id").notNull(),
    invoiceId: integer("invoice_id").notNull(),
    baleId: integer("bale_id").notNull(),
    baleReference: varchar("bale_reference", { length: 100 }).notNull(),
    articleCode: varchar("article_code", { length: 50 }),
    productName: text("product_name"),
    productNameAr: text("product_name_ar"),
    weightKg: decimal("weight_kg", { precision: 15, scale: 3 }).notNull().default("0"),
    scannedAt: timestamp("scanned_at").notNull().defaultNow(),
    scannedBy: varchar("scanned_by", { length: 100 }),
    scannedByName: text("scanned_by_name"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    companyIdx: index("factory_invoice_loading_bales_company_idx").on(t.companyId),
    sessionIdx: index("factory_invoice_loading_bales_session_idx").on(t.sessionId),
    invoiceIdx: index("factory_invoice_loading_bales_invoice_idx").on(t.invoiceId),
    baleIdx: index("factory_invoice_loading_bales_bale_idx").on(t.baleId),
  })
);

export const customerDispatchBaleScans = pgTable(
  "customer_dispatch_bale_scans",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    batchId: integer("batch_id").notNull(),
    truckRideId: integer("truck_ride_id").notNull(),
    baleId: integer("bale_id").notNull(),
    baleReference: varchar("bale_reference", { length: 100 }).notNull(),
    articleCode: varchar("article_code", { length: 50 }),
    productName: text("product_name"),
    productNameAr: text("product_name_ar"),
    weightKg: decimal("weight_kg", { precision: 15, scale: 3 }).notNull().default("0"),
    priceUsed: decimal("price_used", { precision: 20, scale: 2 }).notNull().default("0"),
    amount: decimal("amount", { precision: 20, scale: 2 }).notNull().default("0"),
    scannedBy: text("scanned_by"),
    scannedAt: timestamp("scanned_at").notNull().defaultNow(),
    removedAt: timestamp("removed_at"),
    removalReason: text("removal_reason"),
  },
  (t) => ({
    batchIdx: index("cdbs_batch_idx").on(t.batchId),
    rideIdx: index("cdbs_ride_idx").on(t.truckRideId),
    baleIdx: index("cdbs_bale_idx").on(t.baleId),
  })
);
