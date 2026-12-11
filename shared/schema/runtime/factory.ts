/**
 * Factory production planning, staff tracking, scans and logs.
 *
 * These tables are created by runtime DDL (CREATE TABLE IF NOT EXISTS in the
 * startup migrations and ensure* services). They are declared here so
 * drizzle-kit and the type system see the real schema; the definitions match
 * production column for column and the runtime DDL constraint for constraint
 * (tests/runtime-declared-tables-ddl.test.ts).
 */
import {
  pgTable,
  check,
  serial,
  text,
  timestamp,
  integer,
  varchar,
  numeric,
  index,
  foreignKey,
  unique,
  boolean,
  uniqueIndex,
  date,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { factoryWorkerProductionLinks } from "./factoryHelpers";
export {
  factoryStaffTrackingPeriodClosures,
  factoryWorkerProductionTargetDefaults,
  factoryWorkerProductionLinks,
  factoryWorkerProductionLinkTargetDefaults,
  employeeAttendance,
  factoryProductionPlans,
  factoryProductionPositionPlanEntries,
} from "./factoryHelpers";

export const factoryStaffTrackingEntries = pgTable(
  "factory_staff_tracking_entries",
  {
    id: serial().primaryKey().notNull(),
    companyId: integer("company_id").notNull(),
    pageType: varchar("page_type", { length: 20 }).notNull(),
    periodType: varchar("period_type", { length: 20 }).notNull(),
    periodStart: date("period_start").notNull(),
    periodEnd: date("period_end").notNull(),
    personType: varchar("person_type", { length: 20 }).notNull(),
    personId: integer("person_id").notNull(),
    category: varchar({ length: 150 }),
    targetBales: numeric("target_bales", { precision: 12, scale: 2 }),
    producedBales: numeric("produced_bales", { precision: 12, scale: 2 }),
    status: varchar({ length: 20 }).default("Present").notNull(),
    notes: text(),
    createdBy: varchar("created_by", { length: 255 }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    groupName: varchar("group_name", { length: 200 }),
    targetOverridden: boolean("target_overridden").default(false).notNull(),
    categoryOverridden: boolean("category_overridden").default(false).notNull(),
  },
  (table) => [
    index("factory_staff_tracking_company_period_idx").using(
      "btree",
      table.companyId,
      table.pageType,
      table.periodStart,
      table.periodEnd
    ),
    uniqueIndex("factory_staff_tracking_unique_period_person").using(
      "btree",
      table.companyId,
      table.pageType,
      table.periodType,
      table.periodStart,
      table.periodEnd,
      table.personType,
      table.personId
    ),
    check("factory_staff_tracking_page_check", sql`page_type IN ('production', 'attendance')`),
    check("factory_staff_tracking_period_check", sql`period_type IN ('daily', 'weekly', 'monthly')`),
    check("factory_staff_tracking_person_check", sql`person_type IN ('worker', 'employee')`),
    check("factory_staff_tracking_status_check", sql`status IN ('Present', 'Absent', 'New')`),
    check("factory_staff_tracking_period_order_check", sql`period_end >= period_start`),
    check("factory_staff_tracking_target_nonnegative", sql`(target_bales IS NULL) OR (target_bales >= (0)::numeric)`),
    check(
      "factory_staff_tracking_produced_nonnegative",
      sql`(produced_bales IS NULL) OR (produced_bales >= (0)::numeric)`
    ),
  ]
);

export const factoryStatusBuilderLog = pgTable(
  "factory_status_builder_log",
  {
    id: serial().primaryKey().notNull(),
    companyId: integer("company_id").notNull(),
    sheetId: integer("sheet_id").notNull(),
    sheetName: text("sheet_name").notNull(),
    rowLabel: text("row_label").default("").notNull(),
    columnLabel: text("column_label").default("").notNull(),
    oldValue: text("old_value"),
    newValue: text("new_value"),
    changedBy: text("changed_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("idx_sb_log_company_created").using("btree", table.companyId, table.createdAt.desc().nullsFirst()),
    index("idx_sb_log_sheet").using("btree", table.sheetId),
  ]
);

export const factoryWorkerProductionLinkMembers = pgTable(
  "factory_worker_production_link_members",
  {
    id: serial().primaryKey().notNull(),
    linkId: integer("link_id").notNull(),
    companyId: integer("company_id").notNull(),
    workerId: integer("worker_id").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("factory_worker_production_link_member_lookup_idx").using(
      "btree",
      table.companyId,
      table.workerId,
      table.linkId
    ),
    foreignKey({
      columns: [table.linkId],
      foreignColumns: [factoryWorkerProductionLinks.id],
      name: "factory_worker_production_link_members_link_id_fkey",
    }).onDelete("cascade"),
    unique("factory_worker_production_link_member_unique").on(table.linkId, table.workerId),
  ]
);

export const factoryProductionPlanEntries = pgTable("factory_production_plan_entries", {
  id: serial().primaryKey().notNull(),
  planId: integer("plan_id").notNull(),
  workerId: integer("worker_id").notNull(),
  role: text().default("WORKER").notNull(),
  targetBales: integer("target_bales").default(0).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  teamLeaderWorkerId: integer("team_leader_worker_id"),
  workerCount: integer("worker_count").default(0).notNull(),
});

export const factoryGroundScanItems = pgTable(
  "factory_ground_scan_items",
  {
    id: serial().primaryKey().notNull(),
    companyId: text("company_id").notNull(),
    locationId: integer("location_id"),
    referenceNumber: text("reference_number").notNull(),
    articleCode: text("article_code"),
    productName: text("product_name"),
    weightKg: numeric("weight_kg", { precision: 12, scale: 3 }),
    status: text(),
    isInLoadingOrder: boolean("is_in_loading_order").default(false).notNull(),
    scannedAt: timestamp("scanned_at", { withTimezone: true }).defaultNow().notNull(),
    scannedByUserId: text("scanned_by_user_id"),
  },
  (table) => [
    index("factory_ground_scan_items_company_loc_idx").using("btree", table.companyId, table.locationId),
    uniqueIndex("factory_ground_scan_items_located_ref_canonical_uidx")
      .on(table.companyId, table.locationId, sql`upper(btrim(translate(${table.referenceNumber}, U&'\\061C\\200B\\200C\\200D\\200E\\200F\\202A\\202B\\202C\\202D\\202E\\2060\\2066\\2067\\2068\\2069\\FEFF', ''), U&'\\0009\\000A\\000B\\000C\\000D\\0020\\00A0\\1680\\2000\\2001\\2002\\2003\\2004\\2005\\2006\\2007\\2008\\2009\\200A\\2028\\2029\\202F\\205F\\3000'))`)
      .where(sql`${table.locationId} IS NOT NULL`),
    uniqueIndex("factory_ground_scan_items_all_ref_canonical_uidx")
      .on(table.companyId, sql`upper(btrim(translate(${table.referenceNumber}, U&'\\061C\\200B\\200C\\200D\\200E\\200F\\202A\\202B\\202C\\202D\\202E\\2060\\2066\\2067\\2068\\2069\\FEFF', ''), U&'\\0009\\000A\\000B\\000C\\000D\\0020\\00A0\\1680\\2000\\2001\\2002\\2003\\2004\\2005\\2006\\2007\\2008\\2009\\200A\\2028\\2029\\202F\\205F\\3000'))`)
      .where(sql`${table.locationId} IS NULL`),
    unique("factory_ground_scan_items_company_id_location_id_reference__key").on(
      table.companyId,
      table.locationId,
      table.referenceNumber
    ),
  ]
);

export const factoryDailyBaleScans = pgTable(
  "factory_daily_bale_scans",
  {
    id: serial().primaryKey().notNull(),
    companyId: text("company_id").notNull(),
    scanDate: date("scan_date").notNull(),
    referenceNumber: text("reference_number").notNull(),
    articleCode: text("article_code"),
    productName: text("product_name"),
    weightKg: numeric("weight_kg", { precision: 12, scale: 3 }),
    scannedAt: timestamp("scanned_at", { withTimezone: true }).defaultNow().notNull(),
    scannedByUserId: text("scanned_by_user_id"),
  },
  (table) => [
    index("factory_daily_bale_scans_company_date_idx").using("btree", table.companyId, table.scanDate),
    unique("factory_daily_bale_scans_company_id_scan_date_reference_num_key").on(
      table.companyId,
      table.scanDate,
      table.referenceNumber
    ),
  ]
);

export const customerPriceLists = pgTable(
  "customer_price_lists",
  {
    id: serial().primaryKey().notNull(),
    companyId: integer("company_id").notNull(),
    customerId: integer("customer_id").notNull(),
    articleCode: text("article_code").notNull(),
    pricePerBale: numeric("price_per_bale", { precision: 20, scale: 4 }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("customer_price_lists_customer_idx").using("btree", table.companyId, table.customerId),
    unique("customer_price_lists_company_id_customer_id_article_code_key").on(
      table.companyId,
      table.customerId,
      table.articleCode
    ),
  ]
);

export const factorySheetsSacks = pgTable(
  "factory_sheets_sacks",
  {
    id: serial().primaryKey().notNull(),
    companyId: integer("company_id").notNull(),
    type: text().default("Sheet").notNull(),
    name: text().notNull(),
    size: text(),
    quantity: numeric({ precision: 15, scale: 3 }).default("0").notNull(),
    unitPrice: numeric("unit_price", { precision: 15, scale: 2 }).default("0").notNull(),
    notes: text(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    packQty: integer("pack_qty"),
    pcsPerPack: integer("pcs_per_pack"),
    rowColor: text("row_color"),
    updatedAt: timestamp("updated_at").defaultNow(),
  },
  (table) => [index("idx_factory_sheets_sacks_company").using("btree", table.companyId)]
);

export const factorySheetsSacksLog = pgTable(
  "factory_sheets_sacks_log",
  {
    id: serial().primaryKey().notNull(),
    companyId: integer("company_id").notNull(),
    itemId: integer("item_id").notNull(),
    itemName: text("item_name").notNull(),
    itemType: text("item_type").notNull(),
    action: text().notNull(),
    pieces: integer().default(0).notNull(),
    packs: integer(),
    unitPrice: numeric("unit_price", { precision: 20, scale: 6 }),
    totalValue: numeric("total_value", { precision: 20, scale: 4 }),
    notes: text(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("idx_fss_log_company_created").using("btree", table.companyId, table.createdAt.desc()),
    index("idx_fss_log_item").using("btree", table.itemId),
    check("factory_sheets_sacks_log_action_check", sql`action IN ('IN', 'OUT', 'ADJUST')`),
  ]
);

export {
  factoryRecalcUndoLog,
  factoryReplayConsumedTokens,
  factoryPhysicalBaleDeletions,
  factoryPriorityAutoAllocations,
  factoryPriorityScanHistory,
} from "./factoryRuntimeAuditTables";
