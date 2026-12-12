// Extracted from ./loading-shipping.ts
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
import { sql } from "drizzle-orm";
import { companies, locations } from "../common";
import { customers } from "../erp";
import { factoryBales } from "./raw-stock-mix";

// ─── Factory V3 Loads ─────────────────────────────────────────────────────────
export const factoryV3Loads = pgTable(
  "factory_v3_loads",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    proformaId: integer("proforma_id").notNull(),
    loadName: text("load_name").notNull(),
    expectedLoadDate: date("expected_load_date").notNull(),
    notes: text("notes"),
    status: text("status").notNull().default("expected_to_load"),
    // users.id is a varchar UUID; these were integer and broke every write.
    createdBy: varchar("created_by"),
    createdByName: text("created_by_name"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    startedAt: timestamp("started_at"),
    finalizedAt: timestamp("finalized_at"),
    finalizedBy: varchar("finalized_by"),
    finalizedByName: text("finalized_by_name"),
    cancelledAt: timestamp("cancelled_at"),
    // Wave 17 B: the factory invoice (customer_orders row) the finalize created;
    // ensured at boot by ensureFactoryCostBasisSchema.
    customerOrderId: integer("customer_order_id"),
  },
  (t) => ({
    companyIdx: index("factory_v3_loads_company_idx").on(t.companyId),
  })
);

// ─── Factory V3 Load Bales ────────────────────────────────────────────────────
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

// ─── Factory Invoice Loading Sessions ────────────────────────────────────────
export const factoryInvoiceLoadingSessions = pgTable(
  "factory_invoice_loading_sessions",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    invoiceId: integer("invoice_id").notNull(),
    customerId: integer("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "restrict" }),
    locationId: integer("location_id").references(() => locations.id, { onDelete: "restrict" }),
    status: text("status").notNull().default("OPEN"),
    truckNo: text("truck_no"),
    driverName: text("driver_name"),
    notes: text("notes"),
    createdBy: varchar("created_by", { length: 100 }),
    createdByName: text("created_by_name"),
    startedAt: timestamp("started_at").notNull().defaultNow(),
    completedAt: timestamp("completed_at"),
    cancelledAt: timestamp("cancelled_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    invoiceIdx: index("factory_invoice_loading_sessions_invoice_idx").on(t.invoiceId),
    companyIdx: index("factory_invoice_loading_sessions_company_idx").on(t.companyId),
    statusIdx: index("factory_invoice_loading_sessions_status_idx").on(t.status),
  })
);

// ─── Factory Invoice Loading Bales ────────────────────────────────────────────
// IMPORTANT: No unique(companyId, invoiceId, baleId) constraint here.
// Cancelled sessions keep their bale rows for audit history.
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

// ─── Factory Account WhatsApp Rules ──────────────────────────────────────────
export const factoryAccountWhatsappRules = pgTable(
  "factory_account_whatsapp_rules",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    ledgerAccountId: integer("ledger_account_id").notNull(),
    enabled: boolean("enabled").notNull().default(false),
    whatsappChatId: text("whatsapp_chat_id"),
    sendOnPayment: boolean("send_on_payment").notNull().default(true),
    sendOnReceipt: boolean("send_on_receipt").notNull().default(true),
    sendOnJournal: boolean("send_on_journal").notNull().default(true),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    uniqueAccountRule: uniqueIndex("factory_account_wa_rules_unique").on(t.companyId, t.ledgerAccountId),
    accountIdx: index("factory_account_wa_rules_account_idx").on(t.ledgerAccountId),
  })
);

// Non-ledger rules have their own typed account identity.
export const partyAccountWhatsappRules = pgTable(
  "party_account_whatsapp_rules",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull().references(() => companies.id, { onDelete: "restrict" }),
    accountType: text("account_type").notNull(),
    accountId: integer("account_id").notNull(),
    enabled: boolean("enabled").notNull().default(false),
    whatsappChatId: text("whatsapp_chat_id"),
    sendOnPayment: boolean("send_on_payment").notNull().default(true),
    sendOnReceipt: boolean("send_on_receipt").notNull().default(true),
    sendOnJournal: boolean("send_on_journal").notNull().default(true),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    uniqueAccountRule: uniqueIndex("party_account_whatsapp_rules_company_account_unique").on(t.companyId, t.accountType, t.accountId),
    companyIdx: index("party_account_whatsapp_rules_company_idx").on(t.companyId),
    accountIdx: index("party_account_whatsapp_rules_account_idx").on(t.accountId),
  })
);

// ─── Factory Production Sessions ─────────────────────────────────────────────
export const factoryProductionSessions = pgTable(
  "factory_production_sessions",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    sessionDate: varchar("session_date", { length: 10 })
      .notNull()
      .default(sql`CURRENT_DATE`),
    productionEndedAt: timestamp("production_ended_at"),
    productionEndedBy: text("production_ended_by"),
    workerMatrixWhatsappSentAt: timestamp("worker_matrix_whatsapp_sent_at"),
    workerMatrixWhatsappMessageId: text("worker_matrix_whatsapp_message_id"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    uniqueSession: uniqueIndex("factory_production_sessions_unique").on(t.companyId, t.sessionDate),
    companyIdx: index("factory_production_sessions_company_idx").on(t.companyId),
  })
);
