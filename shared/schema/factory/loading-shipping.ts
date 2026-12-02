import {
  pgTable,
  text,
  serial,
  integer,
  date,
  boolean,
  timestamp,
  uniqueIndex,
  index,
  jsonb,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";
import { customerOrders } from "./customer-orders";
import {
  factoryV3Loads,
  factoryV3LoadBales,
  factoryInvoiceLoadingSessions,
  factoryInvoiceLoadingBales,
  factoryAccountWhatsappRules,
  partyAccountWhatsappRules,
  factoryProductionSessions,
} from "./loading-shipping-helpers";
export {
  factoryV3Loads,
  factoryV3LoadBales,
  factoryInvoiceLoadingSessions,
  factoryInvoiceLoadingBales,
  factoryAccountWhatsappRules,
  partyAccountWhatsappRules,
  factoryProductionSessions,
} from "./loading-shipping-helpers";

// ─── Factory Sheets ───────────────────────────────────────────────────────────
export const factorySheets = pgTable(
  "factory_sheets",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    name: text("name").notNull(),
    orderIndex: integer("order_index").notNull().default(0),
    columns: jsonb("columns").notNull().default([]),
    rows: jsonb("rows").notNull().default([]),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    companyIdx: index("factory_sheets_company_idx").on(t.companyId),
  })
);

export const insertFactorySheetSchema = createInsertSchema(factorySheets).omit({
  id: true,
  updatedAt: true,
});
export type FactorySheet = typeof factorySheets.$inferSelect;
export type InsertFactorySheet = z.infer<typeof insertFactorySheetSchema>;

export const insertFactoryV3LoadSchema = createInsertSchema(factoryV3Loads).omit({
  id: true,
  createdAt: true,
  startedAt: true,
  finalizedAt: true,
  cancelledAt: true,
});
export type FactoryV3Load = typeof factoryV3Loads.$inferSelect;
export type InsertFactoryV3Load = z.infer<typeof insertFactoryV3LoadSchema>;

export const insertFactoryV3LoadBaleSchema = createInsertSchema(factoryV3LoadBales).omit({
  id: true,
  addedAt: true,
  removedAt: true,
});
export type FactoryV3LoadBale = typeof factoryV3LoadBales.$inferSelect;
export type InsertFactoryV3LoadBale = z.infer<typeof insertFactoryV3LoadBaleSchema>;

export const insertFactoryInvoiceLoadingSessionSchema = createInsertSchema(factoryInvoiceLoadingSessions).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
  startedAt: true,
});
export type InsertFactoryInvoiceLoadingSession = z.infer<typeof insertFactoryInvoiceLoadingSessionSchema>;
export type FactoryInvoiceLoadingSession = typeof factoryInvoiceLoadingSessions.$inferSelect;

export const insertFactoryInvoiceLoadingBaleSchema = createInsertSchema(factoryInvoiceLoadingBales).omit({
  id: true,
  scannedAt: true,
  createdAt: true,
});
export type FactoryInvoiceLoadingBale = typeof factoryInvoiceLoadingBales.$inferSelect;
export type InsertFactoryInvoiceLoadingBale = z.infer<typeof insertFactoryInvoiceLoadingBaleSchema>;

export const insertFactoryAccountWhatsappRuleSchema = createInsertSchema(factoryAccountWhatsappRules).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export type FactoryAccountWhatsappRule = typeof factoryAccountWhatsappRules.$inferSelect;
export type InsertFactoryAccountWhatsappRule = z.infer<typeof insertFactoryAccountWhatsappRuleSchema>;

export const insertFactoryProductionSessionSchema = createInsertSchema(factoryProductionSessions).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export type FactoryProductionSession = typeof factoryProductionSessions.$inferSelect;
export type InsertFactoryProductionSession = z.infer<typeof insertFactoryProductionSessionSchema>;

// ─── Factory Shipping Container Rows ─────────────────────────────────────────
export const factoryShippingContainerRows = pgTable(
  "factory_shipping_container_rows",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    customerOrderId: integer("customer_order_id")
      .notNull()
      .references(() => customerOrders.id, { onDelete: "restrict" }),
    orderDate: date("order_date").notNull(),
    eta: date("eta"),
    containerArrivedDate: date("container_arrived_date"),
    note: text("note"),
    anything: text("anything"),
    ciNumber: text("ci_number"),
    isDone: boolean("is_done").notNull().default(false),
    doneAt: timestamp("done_at"),
    doneBy: text("done_by"),
    whatsappSentAt: timestamp("whatsapp_sent_at"),
    shippingInvoiceFileName: text("shipping_invoice_file_name"),
    shippingInvoiceOriginalName: text("shipping_invoice_original_name"),
    shippingInvoiceFileUrl: text("shipping_invoice_file_url"),
    shippingInvoiceFileData: text("shipping_invoice_file_data"),
    shippingInvoiceFileType: text("shipping_invoice_file_type"),
    trackingLink: text("tracking_link"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    companyIdx: index("fscr_company_idx").on(t.companyId),
    orderUnique: uniqueIndex("fscr_company_order_unique").on(t.companyId, t.customerOrderId),
  })
);

export const insertFactoryShippingContainerRowSchema = createInsertSchema(factoryShippingContainerRows)
  .omit({
    id: true,
    createdAt: true,
    updatedAt: true,
  })
  .extend({
    companyId: z.number().min(1),
    customerOrderId: z.number().min(1),
    orderDate: z.string().min(1),
    containerArrivedDate: z.string().optional().nullable(),
    note: z.string().optional().nullable(),
    anything: z.string().optional().nullable(),
  });
export type InsertFactoryShippingContainerRow = z.infer<typeof insertFactoryShippingContainerRowSchema>;
export type FactoryShippingContainerRow = typeof factoryShippingContainerRows.$inferSelect;

// ─── Factory Shipping Container Documents ────────────────────────────────────
export const factoryShippingContainerDocuments = pgTable(
  "factory_shipping_container_documents",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    scrId: integer("scr_id")
      .notNull()
      .references(() => factoryShippingContainerRows.id, { onDelete: "cascade" }),
    displayName: text("display_name").notNull(),
    fileName: text("file_name").notNull(),
    originalName: text("original_name").notNull(),
    fileUrl: text("file_url").notNull(),
    fileType: text("file_type"),
    fileSize: integer("file_size"),
    fileData: text("file_data"),
    uploadedBy: text("uploaded_by"),
    uploadedAt: timestamp("uploaded_at").notNull().defaultNow(),
  },
  (t) => ({
    scrIdx: index("fscd_scr_idx").on(t.scrId),
    companyIdx: index("fscd_company_idx").on(t.companyId),
  })
);

export const insertFactoryShippingContainerDocumentSchema = createInsertSchema(factoryShippingContainerDocuments)
  .omit({
    id: true,
    uploadedAt: true,
  })
  .extend({
    companyId: z.number().min(1),
    scrId: z.number().min(1),
    displayName: z.string().min(1),
    fileName: z.string().min(1),
    originalName: z.string().min(1),
    fileUrl: z.string().min(1),
    fileType: z.string().optional().nullable(),
    fileSize: z.number().optional().nullable(),
    fileData: z.string().optional().nullable(),
    uploadedBy: z.string().optional().nullable(),
  });
export type InsertFactoryShippingContainerDocument = z.infer<typeof insertFactoryShippingContainerDocumentSchema>;
export type FactoryShippingContainerDocument = typeof factoryShippingContainerDocuments.$inferSelect;

// ─── Factory Shipping Availability ───────────────────────────────────────────
export const factoryShippingAvailability = pgTable(
  "factory_shipping_availability",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    date: date("date").notNull(),
    shippingCompany: text("shipping_company").notNull(),
    availableContainers: integer("available_containers").notNull().default(0),
    note: text("note"),
    details: text("details"),
    isArchived: boolean("is_archived").notNull().default(false),
    archivedAt: timestamp("archived_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    companyIdx: index("fsa_company_idx").on(t.companyId),
  })
);

export const insertFactoryShippingAvailabilitySchema = createInsertSchema(factoryShippingAvailability)
  .omit({
    id: true,
    isArchived: true,
    archivedAt: true,
    createdAt: true,
  })
  .extend({
    companyId: z.number().min(1),
    date: z.string().min(1),
    shippingCompany: z.string().min(1),
    availableContainers: z.number().int().min(0),
    note: z.string().nullable().optional(),
    details: z.string().nullable().optional(),
  });
export type InsertFactoryShippingAvailability = z.infer<typeof insertFactoryShippingAvailabilitySchema>;
export type FactoryShippingAvailability = typeof factoryShippingAvailability.$inferSelect;

// ─── Factory Scheduled Containers ────────────────────────────────────────────
// Planned containers stay separate from actual container availability.
export const factoryScheduledContainers = pgTable(
  "factory_scheduled_containers",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    date: date("date").notNull(),
    shippingCompany: text("shipping_company").notNull(),
    scheduledContainers: integer("scheduled_containers").notNull().default(0),
    note: text("note"),
    details: text("details"),
    isArchived: boolean("is_archived").notNull().default(false),
    archivedAt: timestamp("archived_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    companyDateIdx: index("fsc_company_date_idx").on(t.companyId, t.date),
  })
);

export const insertFactoryScheduledContainerSchema = createInsertSchema(factoryScheduledContainers)
  .omit({ id: true, isArchived: true, archivedAt: true, createdAt: true })
  .extend({
    companyId: z.number().int().min(1),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Valid date is required"),
    shippingCompany: z.string().trim().min(1),
    scheduledContainers: z.number().int().min(0),
    note: z.string().nullable().optional(),
    details: z.string().nullable().optional(),
  });
export type InsertFactoryScheduledContainer = z.infer<typeof insertFactoryScheduledContainerSchema>;
export type FactoryScheduledContainer = typeof factoryScheduledContainers.$inferSelect;
