// Extracted from ./customer-orders.ts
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
  check,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";
import { locations } from "../common";
import { customers } from "../erp";

// ─── Customer Orders ──────────────────────────────────────────────────────────
export const customerOrders = pgTable(
  "customer_orders",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    customerId: integer("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "restrict" }),
    invoiceNumber: varchar("invoice_number", { length: 50 }),
    orderDate: date("order_date").notNull(),
    proformaIdUsed: integer("proforma_id_used"),
    status: text("status").notNull().default("DRAFT"),
    previousStatus: text("previous_status"),
    subtotalBales: decimal("subtotal_bales", { precision: 20, scale: 2 }).notNull().default("0"),
    freightAmount: decimal("freight_amount", { precision: 20, scale: 2 }).notNull().default("0"),
    otherChargesTotal: decimal("other_charges_total", { precision: 20, scale: 2 }).notNull().default("0"),
    grandTotal: decimal("grand_total", { precision: 20, scale: 2 }).notNull().default("0"),
    totalQtyBales: integer("total_qty_bales").notNull().default(0),
    containerNumber: varchar("container_number", { length: 100 }),
    shippingCompany: varchar("shipping_company", { length: 200 }),
    containerNotes: text("container_notes"),
    bookingInfo: text("booking_info"),
    agentName: varchar("agent_name", { length: 200 }),
    destination: text("destination"),
    verifiedByUserId: integer("verified_by_user_id"),
    verifiedAt: timestamp("verified_at"),
    loadingStartedAt: timestamp("loading_started_at"),
    loadingFinalizedAt: timestamp("loading_finalized_at"),
    finalizedAt: timestamp("finalized_at"),
    locationId: integer("location_id").references(() => locations.id, { onDelete: "restrict" }),
    dispatchBatchId: integer("dispatch_batch_id"),
    isHidden: boolean("is_hidden").notNull().default(false),
    deletedAt: timestamp("deleted_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    companyIdx: index("customer_orders_company_idx").on(t.companyId),
    customerIdx: index("customer_orders_customer_idx").on(t.customerId),
    statusIdx: index("customer_orders_status_idx").on(t.status),
    invoiceIdx: uniqueIndex("customer_orders_invoice_unique").on(t.companyId, t.invoiceNumber),
  })
);

export const insertCustomerOrderSchema = createInsertSchema(customerOrders)
  .omit({
    id: true,
    createdAt: true,
    updatedAt: true,
    deletedAt: true,
  })
  .extend({
    companyId: z.number().min(1, "Company is required"),
    customerId: z.number().min(1, "Customer is required"),
    orderDate: z.string().min(1, "Order date is required"),
    proformaIdUsed: z.number().optional().nullable(),
    status: z.enum(["DRAFT", "LOADING", "PENDING_VERIFICATION", "VERIFIED", "FINALIZED", "CANCELLED"]).optional(),
    previousStatus: z.enum(["DRAFT", "LOADING"]).optional().nullable(),
    subtotalBales: z.string().optional(),
    freightAmount: z.string().optional(),
    otherChargesTotal: z.string().optional(),
    grandTotal: z.string().optional(),
    totalQtyBales: z.number().optional(),
    invoiceNumber: z.string().optional().nullable(),
    containerNumber: z.string().optional().nullable(),
    shippingCompany: z.string().optional().nullable(),
    containerNotes: z.string().optional().nullable(),
    bookingInfo: z.string().optional().nullable(),
    agentName: z.string().optional().nullable(),
    destination: z.string().optional().nullable(),
    verifiedByUserId: z.number().optional().nullable(),
    verifiedAt: z.date().optional().nullable(),
    loadingStartedAt: z.date().optional().nullable(),
    loadingFinalizedAt: z.date().optional().nullable(),
    locationId: z.number().optional().nullable(),
  });

// ─── Priority Scan Loading Configuration ─────────────────────────────────────
// Wave 1 foundation for the Priority Scan workflow. This table is deliberately
// separate from customer_order_bales: changing a color, priority, or enabled
// state can never move or rewrite bales already scanned into a loading.
export const customerOrderPriorityScanConfigs = pgTable(
  "customer_order_priority_scan_configs",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    orderId: integer("order_id")
      .notNull()
      .references(() => customerOrders.id, { onDelete: "cascade" }),
    color: varchar("color", { length: 64 }).notNull(),
    colorKey: varchar("color_key", { length: 64 }).notNull(),
    priority: integer("priority").notNull(),
    enabled: boolean("enabled").notNull().default(true),
    createdBy: varchar("created_by", { length: 100 }),
    createdByName: text("created_by_name"),
    updatedBy: varchar("updated_by", { length: 100 }),
    updatedByName: text("updated_by_name"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    companyOrderUnique: uniqueIndex("copsc_company_order_unique").on(t.companyId, t.orderId),
    activeColorUnique: uniqueIndex("copsc_active_color_unique")
      .on(t.companyId, t.colorKey)
      .where(sql`${t.enabled} = true`),
    activePriorityUnique: uniqueIndex("copsc_active_priority_unique")
      .on(t.companyId, t.priority)
      .where(sql`${t.enabled} = true`),
    companyEnabledPriorityIdx: index("copsc_company_enabled_priority_idx").on(t.companyId, t.enabled, t.priority),
    priorityPositive: check("copsc_priority_positive", sql`${t.priority} > 0`),
  })
);

// ─── Customer Order Bales ─────────────────────────────────────────────────────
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
    // Extra copies of a bale on one order that existed before the unique index (migration 0092).
    legacyDuplicate: boolean("legacy_duplicate").notNull().default(false),
  },
  (t) => ({
    orderIdx: index("customer_order_bales_order_idx").on(t.orderId),
    baleIdx: index("customer_order_bales_bale_idx").on(t.baleId),
    orderBaleUnique: uniqueIndex("customer_order_bales_order_bale_unique")
      .on(t.orderId, t.baleId)
      .where(sql`${t.legacyDuplicate} = false`),
  })
);
