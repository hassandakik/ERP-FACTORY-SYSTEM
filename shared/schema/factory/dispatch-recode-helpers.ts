// Extracted from ./dispatch-recode.ts
import { pgTable, text, varchar, serial, integer, decimal, date, timestamp, index } from "drizzle-orm/pg-core";
import { customers } from "../erp";
import { customerProformas } from "./customer-orders";

// ─── Customer Dispatch Batches ────────────────────────────────────────────────
export const customerDispatchBatches = pgTable(
  "customer_dispatch_batches",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    customerId: integer("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "restrict" }),
    proformaId: integer("proforma_id").references(() => customerProformas.id, { onDelete: "restrict" }),
    batchNumber: varchar("batch_number", { length: 50 }).notNull(),
    batchDate: date("batch_date").notNull(),
    status: text("status").notNull().default("DRAFT"),
    currency: varchar("currency", { length: 3 }).notNull().default("USD"),
    priceMode: text("price_mode").notNull().default("PER_BALE"),
    destination: text("destination"),
    notes: text("notes"),
    finalOrderId: integer("final_order_id"),
    createdBy: text("created_by"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
    cancelledAt: timestamp("cancelled_at"),
  },
  (t) => ({
    companyIdx: index("cdb_company_idx").on(t.companyId),
    customerIdx: index("cdb_customer_idx").on(t.customerId),
    statusIdx: index("cdb_status_idx").on(t.status),
  })
);

// ─── Customer Dispatch Truck Rides ────────────────────────────────────────────
export const customerDispatchTruckRides = pgTable(
  "customer_dispatch_truck_rides",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    batchId: integer("batch_id")
      .notNull()
      .references(() => customerDispatchBatches.id, { onDelete: "restrict" }),
    rideNumber: integer("ride_number").notNull(),
    truckPlate: varchar("truck_plate", { length: 50 }),
    driverName: text("driver_name"),
    destination: text("destination"),
    notes: text("notes"),
    status: text("status").notNull().default("DRAFT"),
    loadedAt: timestamp("loaded_at"),
    dispatchedAt: timestamp("dispatched_at"),
    reopenedAt: timestamp("reopened_at"),
    reopenReason: text("reopen_reason"),
    createdBy: text("created_by"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    batchIdx: index("cdtr_batch_idx").on(t.batchId),
    companyIdx: index("cdtr_company_idx").on(t.companyId),
  })
);

// ─── Customer Dispatch Bale Scans ─────────────────────────────────────────────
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
