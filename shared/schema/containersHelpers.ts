// Extracted from ./containers.ts
import { pgTable, text, varchar, serial, integer, decimal, date, boolean, timestamp, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";
import { locations } from "./common";
import { stockItems } from "./inventory";
import { suppliers } from "./erp";
import { isNonNegativeNumeric } from "../numericString";
import { containers } from "./containersCore";

export const containerOffloads = pgTable("container_offloads", {
  id: serial("id").primaryKey(),
  containerId: integer("container_id")
    .notNull()
    .references(() => containers.id, { onDelete: "restrict" }),
  locationId: integer("location_id")
    .notNull()
    .references(() => locations.id, { onDelete: "restrict" }),
  duties: decimal("duties", { precision: 20, scale: 2 }).notNull().default("0"),
  officeCharges: decimal("office_charges", { precision: 20, scale: 2 }).notNull().default("0"),
  transferCharges: decimal("transfer_charges", { precision: 20, scale: 2 }).notNull().default("0"),
  transportFees: decimal("transport_fees", { precision: 20, scale: 2 }).notNull().default("0"),
  totalCharges: decimal("total_charges", { precision: 20, scale: 2 }).notNull().default("0"),
  totalBales: decimal("total_bales", { precision: 15, scale: 3 }).notNull(),
  additionalCostPerBale: decimal("additional_cost_per_bale", { precision: 20, scale: 2 }).notNull(),
  offloadedAt: timestamp("offloaded_at").notNull().defaultNow(),
  optional: boolean("optional").notNull().default(false),
});

export const insertContainerOffloadSchema = createInsertSchema(containerOffloads)
  .omit({
    id: true,
    offloadedAt: true,
    totalCharges: true,
    totalBales: true,
    additionalCostPerBale: true,
  })
  .extend({
    containerId: z.number().min(1, "Container is required"),
    locationId: z.number().min(1, "Location is required"),
    duties: z.string().refine(isNonNegativeNumeric, "Duties must be a valid non-negative number"),
    officeCharges: z.string().refine(isNonNegativeNumeric, "Office charges must be a valid non-negative number"),
    transferCharges: z.string().refine(isNonNegativeNumeric, "Transfer charges must be a valid non-negative number"),
    transportFees: z.string().refine(isNonNegativeNumeric, "Transport fees must be a valid non-negative number"),
  });

export const offloadRequestSchema = insertContainerOffloadSchema
  .omit({
    containerId: true,
  })
  .extend({
    offloadDate: z
      .string()
      .min(1, "Offload date is required")
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date format (YYYY-MM-DD required)"),
    dutiesAccountId: z.number().nullable().optional(),
    officeChargesAccountId: z.number().nullable().optional(),
    officeChargesCashAccountId: z.number().nullable().optional(),
    transportAccountId: z.number().nullable().optional(),
    additionalCharges: z
      .array(
        z.object({
          description: z.string().min(1, "Description is required"),
          amount: z.number().min(0, "Amount must be non-negative"),
          ledgerAccountId: z.number().min(1, "Ledger account is required"),
        })
      )
      .optional(),
    inventoryCostCorrections: z
      .array(
        z.object({
          stockItemId: z.number().min(1),
          correctRate: z.number().min(0),
        })
      )
      .optional(),
    agentChargeLines: z
      .array(
        z.object({
          description: z.string().optional(),
          amountUsd: z.number().min(0),
          parentAgentAccountId: z.number().min(1),
        })
      )
      .optional(),
  });

export const containerOffloadItems = pgTable("container_offload_items", {
  id: serial("id").primaryKey(),
  offloadId: integer("offload_id")
    .notNull()
    .references(() => containerOffloads.id, { onDelete: "cascade" }),
  stockItemId: integer("stock_item_id")
    .notNull()
    .references(() => stockItems.id, { onDelete: "restrict" }),
  quantity: decimal("quantity", { precision: 15, scale: 3 }).notNull(),
  rate: decimal("rate", { precision: 20, scale: 2 }).notNull(),
  totalValue: decimal("total_value", { precision: 20, scale: 2 }).notNull(),
  // Wave 11: the part of totalValue the stock sub-ledger received (null on
  // legacy lines: all of it), and the part charged to COGS instead (the
  // settlement variance of a shortage the receipt covered, and the sold share
  // of a later charge re-pricing). totalValue = valueMoved + cogsVariance.
  valueMoved: decimal("value_moved", { precision: 20, scale: 2 }),
  cogsVariance: decimal("cogs_variance", { precision: 20, scale: 2 }),
});

export const updateContainerTrackingSchema = z.object({
  shopName: z.string().nullable().optional(),
  eta: z.string().nullable().optional(),
  etaSource: z.enum(["manual", "api", "event"]).optional(),
  transporter: z.string().nullable().optional(),
  transportFee: z.string().nullable().optional(),
  numberPlate: z.string().nullable().optional(),
  trackingLocation: z.string().nullable().optional(),
  borderDate: z.string().nullable().optional(),
  offloadDate: z.string().nullable().optional(),
  agent: z.string().nullable().optional(),
  dutyFee: z.string().nullable().optional(),
  docReceived: z.boolean().optional(),
  trackingDescription: z.string().nullable().optional(),
  docsSentDate: z.string().nullable().optional(),
  freightStatus: z.enum(["Yes", "No", "Pending"]).nullable().optional(),
  trackingLink: z.string().nullable().optional(),
  status: z.string().nullable().optional(),
  blDocs: z.string().nullable().optional(),
});

export const containerTrackingImportRowSchema = z.object({
  containerNumber: z.coerce.string(),
  shopName: z.coerce.string().optional(),
  eta: z.coerce.string().optional(),
  transporter: z.coerce.string().optional(),
  transportFee: z.coerce.string().optional(),
  numberPlate: z.coerce.string().optional(),
  trackingLocation: z.coerce.string().optional(),
  borderDate: z.coerce.string().optional(),
  offloadDate: z.coerce.string().optional(),
  agent: z.coerce.string().optional(),
  dutyFee: z.coerce.string().optional(),
  docReceived: z.union([z.boolean(), z.coerce.string()]).optional(),
  trackingDescription: z.coerce.string().optional(),
});

export const containerDocuments = pgTable(
  "container_documents",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    containerId: integer("container_id")
      .notNull()
      .references(() => containers.id, { onDelete: "cascade" }),
    docTypeId: integer("doc_type_id").notNull(),
    fileName: text("file_name").notNull(),
    storageKey: text("storage_key").notNull(),
    mimeType: varchar("mime_type", { length: 100 }),
    uploadedBy: varchar("uploaded_by"),
    uploadedAt: timestamp("uploaded_at").notNull().defaultNow(),
    fileData: text("file_data"),
  },
  (t) => ({
    companyIdx: index("container_documents_company_idx").on(t.companyId),
    containerIdx: index("container_docs_container_idx").on(t.containerId),
  })
);

export const containerFreight = pgTable(
  "container_freight",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    containerId: integer("container_id")
      .notNull()
      .references(() => containers.id, { onDelete: "cascade" }),
    vendorName: text("vendor_name"),
    vendorSupplierId: integer("vendor_supplier_id").references(() => suppliers.id, { onDelete: "restrict" }),
    freightAmount: decimal("freight_amount", { precision: 20, scale: 2 }).notNull().default("0"),
    currency: varchar("currency", { length: 10 }).notNull().default("USD"),
    dueDate: date("due_date"),
    status: text("status").notNull().default("UNPAID"),
    notes: text("notes"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    companyIdx: index("container_freight_company_idx").on(t.companyId),
    containerIdx: index("container_freight_container_idx").on(t.containerId),
  })
);

export const insertContainerFreightSchema = createInsertSchema(containerFreight)
  .omit({
    id: true,
    createdAt: true,
    updatedAt: true,
  })
  .extend({
    companyId: z.number().min(1),
    containerId: z.number().min(1),
    vendorName: z.string().optional().nullable(),
    vendorSupplierId: z.number().optional().nullable(),
    freightAmount: z.string().min(1, "Freight amount is required"),
    currency: z.string().optional(),
    dueDate: z.string().optional().nullable(),
    status: z.string().optional(),
    notes: z.string().optional().nullable(),
  });

export const containerFreightPayments = pgTable(
  "container_freight_payments",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    containerFreightId: integer("container_freight_id").notNull(),
    containerId: integer("container_id").references(() => containers.id, { onDelete: "restrict" }),
    paymentDate: date("payment_date").notNull(),
    amount: decimal("amount", { precision: 20, scale: 2 }).notNull(),
    method: varchar("method", { length: 50 }),
    reference: text("reference"),
    // users.id is a varchar, and startup migration 002 converts this column to
    // character varying. Declaring it as integer made `drizzle-kit push` fail
    // against any database where that migration had already run.
    createdBy: varchar("created_by"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    companyIdx: index("container_freight_payments_company_idx").on(t.companyId),
    freightIdx: index("freight_payments_freight_idx").on(t.containerFreightId),
  })
);
