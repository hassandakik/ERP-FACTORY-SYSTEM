import { pgTable, text, varchar, serial, integer, decimal, date, boolean, timestamp, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";
import { companies } from "./common";
import { ledgerAccounts } from "./accounting";
import { stockItems } from "./inventory";
import { suppliers, vouchers } from "./erp";

import { containers } from "./containersCore";
import {
  containerOffloads,
  insertContainerOffloadSchema,
  offloadRequestSchema,
  containerOffloadItems,
  updateContainerTrackingSchema,
  containerTrackingImportRowSchema,
  containerDocuments,
  containerFreight,
  insertContainerFreightSchema,
  containerFreightPayments,
} from "./containersHelpers";
export {
  containerOffloads,
  insertContainerOffloadSchema,
  offloadRequestSchema,
  containerOffloadItems,
  updateContainerTrackingSchema,
  containerTrackingImportRowSchema,
  containerDocuments,
  containerFreight,
  insertContainerFreightSchema,
  containerFreightPayments,
} from "./containersHelpers";
export { containers, insertContainerSchema, containerTrackingEvents, containerTrackingChecks } from "./containersCore";
export type { InsertContainer, Container, ContainerTrackingEvent, ContainerTrackingCheck } from "./containersCore";

export const agentDeclarantMappings = pgTable("agent_declarant_mappings", {
  id: serial("id").primaryKey(),
  agentName: varchar("agent_name", { length: 100 }).notNull(),
  companyId: integer("company_id").references(() => companies.id, { onDelete: "cascade" }),
  ledgerAccountId: integer("ledger_account_id").references(() => ledgerAccounts.id, { onDelete: "set null" }),
  aliases: text("aliases").array().notNull().default([]),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const insertAgentDeclarantMappingSchema = createInsertSchema(agentDeclarantMappings).omit({
  id: true,
  createdAt: true,
});
export type InsertAgentDeclarantMapping = z.infer<typeof insertAgentDeclarantMappingSchema>;
export type AgentDeclarantMapping = typeof agentDeclarantMappings.$inferSelect;

export const purchaseOrders = pgTable(
  "purchase_orders",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    poNumber: varchar("po_number", { length: 100 }).notNull(),
    containerId: integer("container_id")
      .notNull()
      .references(() => containers.id, { onDelete: "restrict" }),
    supplierId: integer("supplier_id")
      .notNull()
      .references(() => suppliers.id, { onDelete: "restrict" }),
    voucherId: integer("voucher_id").references(() => vouchers.id, { onDelete: "restrict" }),
    currency: text("currency").notNull().default("USD"),
    // Phase 8: original native purchase currency and approved posting-date rate.
    // Existing monetary columns remain historical USD, including stock valuation.
    historicalExchangeRate: decimal("historical_exchange_rate", { precision: 20, scale: 10 }),
    historicalRateDate: date("historical_rate_date"),
    nativeLineCount: integer("native_line_count"),
    nativeItemsTotal: decimal("native_items_total", { precision: 20, scale: 2 }),
    nativeFreight: decimal("native_freight", { precision: 20, scale: 2 }),
    nativeSurcharge: decimal("native_surcharge", { precision: 20, scale: 2 }),
    nativeFumigation: decimal("native_fumigation", { precision: 20, scale: 2 }),
    nativeDocumentCharges: decimal("native_document_charges", { precision: 20, scale: 2 }),
    nativeDiscount: decimal("native_discount", { precision: 20, scale: 2 }),
    nativeOtherCharges: decimal("native_other_charges", { precision: 20, scale: 2 }),
    itemsTotal: decimal("items_total", { precision: 20, scale: 2 }).default("0"),
    freight: decimal("freight", { precision: 20, scale: 2 }).default("0"),
    surcharge: decimal("surcharge", { precision: 20, scale: 2 }).default("0"),
    fumigation: decimal("fumigation", { precision: 20, scale: 2 }).default("0"),
    documentCharges: decimal("document_charges", { precision: 20, scale: 2 }).default("0"),
    discount: decimal("discount", { precision: 20, scale: 2 }).default("0"),
    otherCharges: decimal("other_charges", { precision: 20, scale: 2 }).default("0"),
    chargesEdited: boolean("charges_edited").default(false),
    freightPaidBy: text("freight_paid_by").default("supplier"),
    freightOwnAccountId: integer("freight_own_account_id"),
    freightParentAccountId: integer("freight_parent_account_id"),
    status: text("status").notNull().default("Open"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    companyIdx: index("purchase_orders_company_idx").on(t.companyId),
  })
);

export const insertPurchaseOrderSchema = createInsertSchema(purchaseOrders)
  .omit({
    id: true,
    createdAt: true,
  })
  .extend({
    companyId: z.number().min(1, "Company is required"),
    poNumber: z.string().min(1, "PO number is required"),
    containerId: z.number().min(1, "Container is required"),
    supplierId: z.number().min(1, "Supplier is required"),
    freight: z.string().optional(),
    surcharge: z.string().optional(),
    fumigation: z.string().optional(),
    documentCharges: z.string().optional(),
    discount: z.string().optional(),
    otherCharges: z.string().optional(),
    chargesEdited: z.boolean().optional(),
    freightPaidBy: z.string().optional(),
    freightOwnAccountId: z.number().optional().nullable(),
    freightParentAccountId: z.number().optional().nullable(),
  });

export type InsertPurchaseOrder = z.infer<typeof insertPurchaseOrderSchema>;
export type PurchaseOrder = typeof purchaseOrders.$inferSelect;

export const poLineItems = pgTable("po_line_items", {
  id: serial("id").primaryKey(),
  poId: integer("po_id")
    .notNull()
    .references(() => purchaseOrders.id, { onDelete: "cascade" }),
  stockItemId: integer("stock_item_id")
    .notNull()
    .references(() => stockItems.id, { onDelete: "restrict" }),
  itemName: text("item_name").notNull(),
  quantity: decimal("quantity", { precision: 15, scale: 3 }).notNull(),
  rate: decimal("rate", { precision: 15, scale: 2 }).notNull(),
  lineTotal: decimal("line_total", { precision: 20, scale: 2 }).notNull(),
  // Native ZMW evidence is immutable once the PO has been posted.
  nativeRate: decimal("native_rate", { precision: 20, scale: 2 }),
  nativeLineTotal: decimal("native_line_total", { precision: 20, scale: 2 }),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const insertPOLineItemSchema = createInsertSchema(poLineItems)
  .omit({
    id: true,
    createdAt: true,
  })
  .extend({
    poId: z.number().min(1, "PO is required"),
    stockItemId: z.number().min(1, "Stock item is required"),
    itemName: z.string().min(1, "Item name is required"),
    quantity: z.string().min(1, "Quantity is required"),
    rate: z.string().min(1, "Rate is required"),
    lineTotal: z.string().min(1, "Line total is required"),
  });

export type InsertPOLineItem = z.infer<typeof insertPOLineItemSchema>;
export type POLineItem = typeof poLineItems.$inferSelect;

export const containerCharges = pgTable("container_charges", {
  id: serial("id").primaryKey(),
  containerId: integer("container_id")
    .notNull()
    .references(() => containers.id, { onDelete: "cascade" }),
  chargeType: text("charge_type").notNull(),
  amount: decimal("amount", { precision: 20, scale: 2 }).notNull(),
  ledgerAccountId: integer("ledger_account_id"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const insertContainerChargeSchema = createInsertSchema(containerCharges)
  .omit({
    id: true,
    createdAt: true,
  })
  .extend({
    containerId: z.number().min(1, "Container is required"),
    chargeType: z.string().min(1, "Charge type is required"),
    amount: z.string().min(1, "Amount is required"),
  });

export type InsertContainerCharge = z.infer<typeof insertContainerChargeSchema>;
export type ContainerCharge = typeof containerCharges.$inferSelect;

export const importLogs = pgTable("import_logs", {
  id: serial("id").primaryKey(),
  fileName: text("file_name").notNull(),
  fileHash: text("file_hash").notNull().unique(),
  rowCount: integer("row_count").notNull(),
  containerId: integer("container_id").references(() => containers.id, { onDelete: "restrict" }),
  status: text("status").notNull(),
  errorMessage: text("error_message"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const insertImportLogSchema = createInsertSchema(importLogs)
  .omit({
    id: true,
    createdAt: true,
  })
  .extend({
    fileName: z.string().min(1, "File name is required"),
    fileHash: z.string().min(1, "File hash is required"),
    rowCount: z.number().min(0, "Row count must be non-negative"),
    status: z.enum(["Success", "Failed", "Pending"]),
  });

export type InsertImportLog = z.infer<typeof insertImportLogSchema>;
export type ImportLog = typeof importLogs.$inferSelect;

export type InsertContainerOffload = z.infer<typeof insertContainerOffloadSchema>;
export type ContainerOffload = typeof containerOffloads.$inferSelect;
export type OffloadRequest = z.infer<typeof offloadRequestSchema>;

export type ContainerOffloadItem = typeof containerOffloadItems.$inferSelect;

export type UpdateContainerTracking = z.infer<typeof updateContainerTrackingSchema>;

export type ContainerTrackingImportRow = z.infer<typeof containerTrackingImportRowSchema>;

export const containerDocumentTypes = pgTable("container_document_types", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id"),
  code: varchar("code", { length: 50 }).notNull().unique(),
  label: text("label").notNull(),
  isRequired: boolean("is_required").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const insertContainerDocumentTypeSchema = createInsertSchema(containerDocumentTypes)
  .omit({
    id: true,
    createdAt: true,
  })
  .extend({
    code: z.string().min(1, "Code is required"),
    label: z.string().min(1, "Label is required"),
    isRequired: z.boolean().optional(),
    companyId: z.number().nullable().optional(),
  });

export type InsertContainerDocumentType = z.infer<typeof insertContainerDocumentTypeSchema>;
export type ContainerDocumentType = typeof containerDocumentTypes.$inferSelect;

export const insertContainerDocumentSchema = createInsertSchema(containerDocuments)
  .omit({
    id: true,
    uploadedAt: true,
  })
  .extend({
    companyId: z.number().min(1),
    containerId: z.number().min(1),
    docTypeId: z.number().min(1),
    fileName: z.string().min(1),
    storageKey: z.string().min(1),
    mimeType: z.string().optional().nullable(),
    uploadedBy: z.string().optional().nullable(),
    fileData: z.string().optional().nullable(),
  });

export type InsertContainerDocument = z.infer<typeof insertContainerDocumentSchema>;
export type ContainerDocument = typeof containerDocuments.$inferSelect;

export type InsertContainerFreight = z.infer<typeof insertContainerFreightSchema>;
export type ContainerFreight = typeof containerFreight.$inferSelect;

export const insertContainerFreightPaymentSchema = createInsertSchema(containerFreightPayments)
  .omit({
    id: true,
    createdAt: true,
  })
  .extend({
    companyId: z.number().min(1),
    containerFreightId: z.number().min(1),
    paymentDate: z.string().min(1, "Payment date is required"),
    amount: z.string().min(1, "Amount is required"),
    method: z.string().optional().nullable(),
    reference: z.string().optional().nullable(),
    createdBy: z.string().optional().nullable(),
  });

export type InsertContainerFreightPayment = z.infer<typeof insertContainerFreightPaymentSchema>;
export type ContainerFreightPayment = typeof containerFreightPayments.$inferSelect;
