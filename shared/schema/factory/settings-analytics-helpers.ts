// Extracted from ./settings-analytics.ts
import { pgTable, text, varchar, serial, integer, decimal, date, boolean, timestamp, index } from "drizzle-orm/pg-core";
import { factoryBales } from "./raw-stock-mix";
import { factoryContainers, factorySuppliers } from "./suppliers-containers";

// ─── Factory Alerts ───────────────────────────────────────────────────────────
export const factoryAlerts = pgTable(
  "factory_alerts",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    type: varchar("type", { length: 50 }).notNull(),
    severity: varchar("severity", { length: 20 }).notNull().default("info"),
    title: varchar("title", { length: 255 }).notNull(),
    message: text("message"),
    entityType: varchar("entity_type", { length: 50 }),
    entityId: integer("entity_id"),
    isRead: boolean("is_read").notNull().default(false),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    companyIdx: index("factory_alerts_company_idx").on(t.companyId),
    readIdx: index("factory_alerts_read_idx").on(t.companyId, t.isRead),
  })
);

// ─── Factory Waste Entries ────────────────────────────────────────────────────
export const factoryWasteEntries = pgTable(
  "factory_waste_entries",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    date: date("date").notNull(),
    mixBatchId: integer("mix_batch_id"),
    supplierId: integer("supplier_id").references(() => factorySuppliers.id, { onDelete: "restrict" }),
    containerId: integer("container_id").references(() => factoryContainers.id, { onDelete: "restrict" }),
    wasteType: varchar("waste_type", { length: 50 }),
    kgWaste: decimal("kg_waste", { precision: 15, scale: 3 }).notNull(),
    reason: text("reason"),
    // users.id is a varchar, and startup migration 002 converts this column to
    // character varying. Declaring it as integer made `drizzle-kit push` fail
    // against any database where that migration had already run.
    createdBy: varchar("created_by"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    companyIdx: index("factory_waste_company_idx").on(t.companyId),
    dateIdx: index("factory_waste_date_idx").on(t.companyId, t.date),
  })
);

// ─── Factory Supplier Score Snapshots ────────────────────────────────────────
export const factorySupplierScoreSnapshots = pgTable(
  "factory_supplier_score_snapshots",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    supplierId: integer("supplier_id")
      .notNull()
      .references(() => factorySuppliers.id, { onDelete: "restrict" }),
    fromDate: date("from_date").notNull(),
    toDate: date("to_date").notNull(),
    totalKg: decimal("total_kg", { precision: 15, scale: 3 }).default("0"),
    wasteKg: decimal("waste_kg", { precision: 15, scale: 3 }).default("0"),
    wastePct: decimal("waste_pct", { precision: 8, scale: 2 }).default("0"),
    avgCostPerKg: decimal("avg_cost_per_kg", { precision: 12, scale: 4 }).default("0"),
    outputBales: integer("output_bales").default(0),
    score0to100: integer("score_0_to_100").default(0),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    companySupplierIdx: index("factory_supplier_score_company_idx").on(t.companyId, t.supplierId),
  })
);

// ─── Factory Bale Cost Snapshots ──────────────────────────────────────────────
export const factoryBaleCostSnapshots = pgTable(
  "factory_bale_cost_snapshots",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    baleId: integer("bale_id")
      .notNull()
      .references(() => factoryBales.id, { onDelete: "cascade" }),
    materialCost: decimal("material_cost", { precision: 15, scale: 4 }).default("0"),
    laborCost: decimal("labor_cost", { precision: 15, scale: 4 }).default("0"),
    overheadCost: decimal("overhead_cost", { precision: 15, scale: 4 }).default("0"),
    freightAllocated: decimal("freight_allocated", { precision: 15, scale: 4 }).default("0"),
    totalCost: decimal("total_cost", { precision: 15, scale: 4 }).default("0"),
    salePrice: decimal("sale_price", { precision: 15, scale: 4 }),
    profit: decimal("profit", { precision: 15, scale: 4 }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    baleIdx: index("factory_bale_cost_bale_idx").on(t.baleId),
    companyIdx: index("factory_bale_cost_company_idx").on(t.companyId),
  })
);

// ─── Factory Bale Waste Dispatches ───────────────────────────────────────────
export const factoryBaleWasteDispatches = pgTable(
  "factory_bale_waste_dispatches",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    dispatchNumber: text("dispatch_number").notNull(),
    dispatchDate: date("dispatch_date").notNull(),
    notes: text("notes"),
    totalBales: integer("total_bales").notNull().default(0),
    totalWeightKg: decimal("total_weight_kg", { precision: 15, scale: 3 }).notNull().default("0"),
    totalCostWrittenOff: decimal("total_cost_written_off", { precision: 15, scale: 2 }).notNull().default("0"),
    // users.id is a varchar, and startup migration 002 converts this column to
    // character varying on any database that still has the original integer.
    // Declaring it as integer contradicted both, so a `drizzle-kit push` could
    // try to convert a live varchar column back to integer.
    createdBy: varchar("created_by"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    companyIdx: index("factory_bale_waste_dispatches_company_idx").on(t.companyId),
  })
);
