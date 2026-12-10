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
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";
import { companies } from "../common";
import { customers, vouchers } from "../erp";
import { isNonNegativeNumeric } from "../../numericString";
import {
  customerOrders,
  insertCustomerOrderSchema,
  customerOrderPriorityScanConfigs,
  customerOrderBales,
} from "./customer-orders-helpers";
export {
  customerOrders,
  insertCustomerOrderSchema,
  customerOrderPriorityScanConfigs,
  customerOrderBales,
} from "./customer-orders-helpers";

// ─── Customer Proformas ───────────────────────────────────────────────────────
export const customerProformas = pgTable(
  "customer_proformas",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    customerId: integer("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    destination: text("destination"),
    isActive: boolean("is_active").notNull().default(false),
    status: text("status").notNull().default("ACTIVE"),
    deletedAt: timestamp("deleted_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    companyIdx: index("customer_proformas_company_idx").on(t.companyId),
    customerCompanyIdx: index("customer_proformas_customer_company_idx").on(t.customerId, t.companyId),
  })
);

export const insertCustomerProformaSchema = createInsertSchema(customerProformas)
  .omit({
    id: true,
    createdAt: true,
    updatedAt: true,
    deletedAt: true,
  })
  .extend({
    companyId: z.number().min(1, "Company is required"),
    customerId: z.number().min(1, "Customer is required"),
    name: z.string().min(1, "Proforma name is required"),
    destination: z.string().trim().min(1).max(120).optional().nullable(),
    isActive: z.boolean().optional(),
    status: z.enum(["ACTIVE", "PARTIALLY_DISPATCHED", "FULLY_INVOICED", "CANCELLED"]).optional(),
  });

export type InsertCustomerProforma = z.infer<typeof insertCustomerProformaSchema>;
export type CustomerProforma = typeof customerProformas.$inferSelect;

// ─── Customer Proforma Lines ──────────────────────────────────────────────────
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

export type InsertCustomerOrder = z.infer<typeof insertCustomerOrderSchema>;
export type CustomerOrder = typeof customerOrders.$inferSelect;

export const insertCustomerOrderPriorityScanConfigSchema = createInsertSchema(customerOrderPriorityScanConfigs)
  .omit({
    id: true,
    createdAt: true,
    updatedAt: true,
  })
  .extend({
    companyId: z.number().int().positive(),
    orderId: z.number().int().positive(),
    color: z.string().trim().min(1).max(64),
    colorKey: z.string().trim().min(1).max(64),
    priority: z.number().int().positive(),
    enabled: z.boolean().optional(),
    createdBy: z.string().optional().nullable(),
    createdByName: z.string().optional().nullable(),
    updatedBy: z.string().optional().nullable(),
    updatedByName: z.string().optional().nullable(),
  });

export type InsertCustomerOrderPriorityScanConfig = z.infer<typeof insertCustomerOrderPriorityScanConfigSchema>;
export type CustomerOrderPriorityScanConfig = typeof customerOrderPriorityScanConfigs.$inferSelect;

// ─── Customer Order Lines ─────────────────────────────────────────────────────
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

export type CustomerOrderLine = typeof customerOrderLines.$inferSelect;

export type CustomerOrderBale = typeof customerOrderBales.$inferSelect;

// ─── Customer Order Bales History ─────────────────────────────────────────────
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

// ─── Customer Order Expected Lines ────────────────────────────────────────────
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

export const insertCustomerOrderExpectedLineSchema = createInsertSchema(customerOrderExpectedLines).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export type InsertCustomerOrderExpectedLine = z.infer<typeof insertCustomerOrderExpectedLineSchema>;
export type CustomerOrderExpectedLine = typeof customerOrderExpectedLines.$inferSelect;

// ─── Customer Order Charges ───────────────────────────────────────────────────
export const customerOrderCharges = pgTable(
  "customer_order_charges",
  {
    id: serial("id").primaryKey(),
    orderId: integer("order_id")
      .notNull()
      .references(() => customerOrders.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    amount: decimal("amount", { precision: 20, scale: 2 }).notNull(),
    chargeType: text("charge_type").notNull().default("OTHER"),
    ledgerAccountId: integer("ledger_account_id"),
    voucherId: integer("voucher_id").references(() => vouchers.id, { onDelete: "restrict" }),
  },
  (t) => ({
    orderIdx: index("customer_order_charges_order_idx").on(t.orderId),
  })
);

export type CustomerOrderCharge = typeof customerOrderCharges.$inferSelect;

// ─── Customer Invoice Sequences ───────────────────────────────────────────────
export const customerInvoiceSequences = pgTable(
  "customer_invoice_sequences",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    nextNumber: integer("next_number").notNull().default(1),
  },
  (t) => ({
    uniqueCompanyId: uniqueIndex("customer_invoice_sequences_company_unique").on(t.companyId),
  })
);

export type CustomerInvoiceSequence = typeof customerInvoiceSequences.$inferSelect;

// ─── Frozen invoice documents ─────────────────────────────────────────────────
// One canonical invoice document per finalized order, so every later Excel/PDF
// export reproduces what was finalized. Written by
// server/services/invoice-document/factoryInvoiceDocumentService.ts, which also creates the table
// at startup.
export const factoryInvoiceDocumentSnapshots = pgTable(
  "factory_invoice_document_snapshots",
  {
    orderId: integer("order_id")
      .primaryKey()
      .references(() => customerOrders.id, { onDelete: "cascade" }),
    companyId: integer("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    snapshot: jsonb("snapshot").notNull(),
    frozenAt: timestamp("frozen_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    companyOrderIdx: index("factory_invoice_document_snapshots_company_idx").on(t.companyId, t.orderId),
  })
);
