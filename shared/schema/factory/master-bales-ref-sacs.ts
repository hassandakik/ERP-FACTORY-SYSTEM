import { sql } from "drizzle-orm";
import {
  bigint,
  date,
  decimal,
  foreignKey,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  unique,
  varchar,
} from "drizzle-orm/pg-core";
import { companies, locations } from "../common";
import { factoryBaleProducts } from "../factoryBilingualTablesHelpers";
import { factoryPosSales } from "./pos-transport";

// Independent physical stock; not a factory_bales row and no accounting cost.
export const factoryMasterBales = pgTable(
  "factory_master_bales",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id")
      .notNull()
      .references(() => companies.id),
    productId: integer("product_id").notNull(),
    locationId: integer("location_id").notNull(),
    referenceNumber: text("reference_number")
      .generatedAlwaysAs(sql`'MB-'::text || id::text`)
      .notNull()
      .unique(),
    originalWeightKg: decimal("original_weight_kg", { precision: 15, scale: 3 }).notNull(),
    businessDate: date("business_date").notNull(),
    notes: text("notes"),
    createdBy: varchar("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    allocationVersion: bigint("allocation_version", { mode: "bigint" }).notNull().default(sql`0`),
  },
  (t) => [
    unique("factory_master_bales_scope_uq").on(t.companyId, t.id),
    foreignKey({
      name: "factory_master_bales_product_fk",
      columns: [t.companyId, t.productId],
      foreignColumns: [factoryBaleProducts.companyId, factoryBaleProducts.id],
    }),
    foreignKey({
      name: "factory_master_bales_location_fk",
      columns: [t.companyId, t.locationId],
      foreignColumns: [locations.companyId, locations.id],
    }),
    index("factory_master_bales_filter_idx").on(t.companyId, t.locationId, t.businessDate),
  ]
);

// Product and location are inherited from the master; the current sale link is cleared only by POS reversal.
export const factoryRefSacs = pgTable(
  "factory_ref_sacs",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    masterBaleId: integer("master_bale_id").notNull(),
    referenceNumber: text("reference_number")
      .generatedAlwaysAs(sql`'REFSAC-'::text || id::text`)
      .notNull()
      .unique(),
    weightKg: decimal("weight_kg", { precision: 15, scale: 3 }).notNull(),
    sellingPrice: decimal("selling_price", { precision: 20, scale: 2 }).notNull(),
    currencyCode: varchar("currency_code", { length: 10 }).notNull().default("USD"),
    createdBy: varchar("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    voidedBy: varchar("voided_by"),
    soldSaleId: integer("sold_sale_id"),
  },
  (t) => [
    foreignKey({
      name: "factory_ref_sacs_parent_fk",
      columns: [t.companyId, t.masterBaleId],
      foreignColumns: [factoryMasterBales.companyId, factoryMasterBales.id],
    }),
    index("factory_ref_sacs_parent_idx").on(t.companyId, t.masterBaleId),
    foreignKey({ name: "factory_ref_sacs_sold_sale_fk", columns: [t.companyId, t.soldSaleId], foreignColumns: [factoryPosSales.companyId, factoryPosSales.id] }),
    index("factory_ref_sacs_sold_sale_idx").on(t.companyId, t.soldSaleId),
  ]
);

export type FactoryMasterBale = typeof factoryMasterBales.$inferSelect;
export type FactoryRefSac = typeof factoryRefSacs.$inferSelect;
