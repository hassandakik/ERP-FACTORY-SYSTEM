// Extracted from ./sp.ts
import { pgTable, text, varchar, serial, integer, decimal, date, timestamp, index } from "drizzle-orm/pg-core";

export const spContainers = pgTable(
  "sp_containers",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    supplierId: integer("supplier_id"),
    supplierName: text("supplier_name").notNull(),
    containerNumber: varchar("container_number", { length: 100 }),
    invoiceNumber: varchar("invoice_number", { length: 100 }).notNull(),
    invoiceDate: date("invoice_date").notNull(),
    invoiceTotalUsd: decimal("invoice_total_usd", { precision: 20, scale: 4 }).notNull().default("0"),
    discountPct: decimal("discount_pct", { precision: 8, scale: 4 }).default("0"),
    // Supplier-invoice charges stated on the container (from the PO Import Excel or
    // typed in). They are part of the invoice total and become landed cost at
    // offload automatically, credited to SP Cost Clearing like the base goods cost.
    freightEstimateUsd: decimal("freight_estimate_usd", { precision: 20, scale: 4 }).default("0"),
    surchargeUsd: decimal("surcharge_usd", { precision: 20, scale: 4 }).default("0"),
    fumigationUsd: decimal("fumigation_usd", { precision: 20, scale: 4 }).default("0"),
    documentChargesUsd: decimal("document_charges_usd", { precision: 20, scale: 4 }).default("0"),
    status: varchar("status", { length: 20 }).notNull().default("open"),
    goodsOtwVoucherId: integer("goods_otw_voucher_id"),
    notes: text("notes"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    companyIdx: index("sp_containers_company_idx").on(t.companyId),
  })
);

export const spStockMovements = pgTable(
  "sp_stock_movements",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    containerId: integer("container_id"),
    offloadId: integer("offload_id"),
    containerLineId: integer("container_line_id"),
    sourceType: varchar("source_type", { length: 40 }).default("offload"),
    articleCode: varchar("article_code", { length: 100 }).notNull(),
    description: text("description"),
    stockItemId: integer("stock_item_id"),
    locationId: integer("location_id"),
    qtyIn: decimal("qty_in", { precision: 15, scale: 4 }).notNull().default("0"),
    qtyRemaining: decimal("qty_remaining", { precision: 15, scale: 4 }).notNull().default("0"),
    baseUnitCostUsd: decimal("base_unit_cost_usd", { precision: 20, scale: 6 }).notNull().default("0"),
    landedUnitCostUsd: decimal("landed_unit_cost_usd", { precision: 20, scale: 6 }).notNull().default("0"),
    finalUnitCostUsd: decimal("final_unit_cost_usd", { precision: 20, scale: 6 }).notNull().default("0"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    companyIdx: index("sp_stock_movements_company_idx").on(t.companyId),
    containerIdx: index("sp_stock_movements_container_idx").on(t.containerId),
  })
);
