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
import { factoryBaleProducts } from "./factory/suppliers-containers-helpers";
import { stockItems } from "./inventory";

/**
 * The one product master over the ERP (`stock_items`) and Factory
 * (`factory_bale_products`) forks (migration 0114, docs/engineering/single-masters.md).
 *
 * One row per fork row, kept in sync by the database: application code only
 * reads it. Quantities, costs and weights stay on the forks. `bale_products`
 * (ERP bales) is not included.
 */
export const productMasters = pgTable(
  "product_masters",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    sourceKind: varchar("source_kind", { length: 10 }).notNull().$type<"erp" | "factory">(),
    /** One unit of the row: an ERP item in its own unit of measure, or one Factory bale. */
    unitKind: varchar("unit_kind", { length: 10 }).notNull().$type<"item" | "bale">(),
    stockItemId: integer("stock_item_id").references(() => stockItems.id, { onDelete: "cascade", onUpdate: "cascade" }),
    factoryBaleProductId: integer("factory_bale_product_id").references(() => factoryBaleProducts.id, {
      onDelete: "cascade",
      onUpdate: "cascade",
    }),
    code: text("code"),
    /** Factory only. */
    articleCode: text("article_code"),
    name: text("name").notNull(),
    /** Factory only. */
    nameAr: text("name_ar"),
    /** Factory only. */
    nameFr: text("name_fr"),
    sellingPrice: decimal("selling_price", { precision: 20, scale: 2 }),
    isActive: boolean("is_active").notNull().default(true),
    deletedAt: timestamp("deleted_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("product_masters_company_idx").on(t.companyId),
    unique("product_masters_stock_item_unique").on(t.stockItemId),
    unique("product_masters_factory_bale_product_unique").on(t.factoryBaleProductId),
    check(
      "product_masters_one_fork",
      sql`(source_kind = 'erp' AND unit_kind = 'item' AND stock_item_id IS NOT NULL AND factory_bale_product_id IS NULL) OR (source_kind = 'factory' AND unit_kind = 'bale' AND factory_bale_product_id IS NOT NULL AND stock_item_id IS NULL)`
    ),
  ]
);

export type ProductMaster = typeof productMasters.$inferSelect;
