import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  decimal,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  unique,
  varchar,
} from "drizzle-orm/pg-core";
import { companies } from "./common";
import { companyScopedSuppliers } from "./supplierCompanyScope";
import { factorySuppliers } from "./factory/suppliers-containers-helpers";

/**
 * The one supplier master over the ERP (`suppliers`) and Factory
 * (`factory_suppliers`) forks (migration 0072, docs/engineering/single-masters.md).
 *
 * One row per fork row. The database keeps it in sync: triggers on both forks
 * upsert the master on every insert/update and the fork foreign key cascades
 * deletes, so application code only reads it. Read supplier identity (name,
 * code, contact, active state) from here instead of joining both forks.
 */
export const supplierMasters = pgTable(
  "supplier_masters",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    sourceKind: varchar("source_kind", { length: 10 }).notNull().$type<"erp" | "factory">(),
    erpSupplierId: integer("erp_supplier_id").references(() => companyScopedSuppliers.id, { onDelete: "cascade" }),
    factorySupplierId: integer("factory_supplier_id").references(() => factorySuppliers.id, { onDelete: "cascade" }),
    code: varchar("code", { length: 50 }),
    displayName: text("display_name").notNull(),
    phone: text("phone"),
    email: text("email"),
    address: text("address"),
    openingBalance: decimal("opening_balance", { precision: 20, scale: 4 }).notNull().default("0"),
    isActive: boolean("is_active").notNull().default(true),
    deletedAt: timestamp("deleted_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("supplier_masters_company_idx").on(t.companyId),
    unique("supplier_masters_erp_supplier_unique").on(t.erpSupplierId),
    unique("supplier_masters_factory_supplier_unique").on(t.factorySupplierId),
    check(
      "supplier_masters_one_fork",
      sql`(source_kind = 'erp' AND erp_supplier_id IS NOT NULL AND factory_supplier_id IS NULL) OR (source_kind = 'factory' AND factory_supplier_id IS NOT NULL AND erp_supplier_id IS NULL)`
    ),
  ]
);

export type SupplierMaster = typeof supplierMasters.$inferSelect;
