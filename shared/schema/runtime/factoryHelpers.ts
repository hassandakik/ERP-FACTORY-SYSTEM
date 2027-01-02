// Extracted from ./factory.ts
import {
  pgTable,
  check,
  serial,
  text,
  timestamp,
  integer,
  varchar,
  numeric,
  jsonb,
  index,
  foreignKey,
  unique,
  boolean,
  uniqueIndex,
  date,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { companies } from "../common";
import { employees } from "../erp/parties";
import { factoryProductionPositions } from "../factory/production-positions";

export const factoryStaffTrackingPeriodClosures = pgTable(
  "factory_staff_tracking_period_closures",
  {
    id: serial().primaryKey().notNull(),
    companyId: integer("company_id").notNull(),
    pageType: varchar("page_type", { length: 20 }).notNull(),
    periodType: varchar("period_type", { length: 20 }).notNull(),
    periodStart: date("period_start").notNull(),
    periodEnd: date("period_end").notNull(),
    endedBy: varchar("ended_by", { length: 255 }),
    endedAt: timestamp("ended_at").defaultNow().notNull(),
  },
  (table) => [
    unique("factory_staff_tracking_closure_unique").on(
      table.companyId,
      table.pageType,
      table.periodType,
      table.periodStart,
      table.periodEnd
    ),
    check("factory_staff_tracking_closure_page_check", sql`page_type IN ('production', 'attendance')`),
    check("factory_staff_tracking_closure_period_check", sql`period_type IN ('daily', 'weekly', 'monthly')`),
    check("factory_staff_tracking_closure_period_order_check", sql`period_end >= period_start`),
  ]
);

export const factoryWorkerProductionTargetDefaults = pgTable(
  "factory_worker_production_target_defaults",
  {
    id: serial().primaryKey().notNull(),
    companyId: integer("company_id").notNull(),
    workerId: integer("worker_id").notNull(),
    effectiveFrom: date("effective_from").notNull(),
    category: varchar({ length: 150 }),
    targetBales: numeric("target_bales", { precision: 12, scale: 2 }),
    createdBy: varchar("created_by", { length: 255 }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    index("factory_worker_production_target_default_lookup_idx").using(
      "btree",
      table.companyId,
      table.workerId,
      table.effectiveFrom.desc().nullsFirst()
    ),
    uniqueIndex("factory_worker_production_target_default_unique").using(
      "btree",
      table.companyId,
      table.workerId,
      table.effectiveFrom
    ),
    check(
      "factory_worker_production_target_default_nonnegative",
      sql`(target_bales IS NULL) OR (target_bales >= (0)::numeric)`
    ),
  ]
);

export const factoryWorkerProductionLinks = pgTable(
  "factory_worker_production_links",
  {
    id: serial().primaryKey().notNull(),
    companyId: integer("company_id").notNull(),
    effectiveFrom: date("effective_from").notNull(),
    effectiveTo: date("effective_to"),
    createdBy: varchar("created_by", { length: 255 }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    index("factory_worker_production_link_lookup_idx").using(
      "btree",
      table.companyId,
      table.effectiveFrom,
      table.effectiveTo
    ),
    check(
      "factory_worker_production_link_period_check",
      sql`(effective_to IS NULL) OR (effective_to >= effective_from)`
    ),
  ]
);

export const factoryWorkerProductionLinkTargetDefaults = pgTable(
  "factory_worker_production_link_target_defaults",
  {
    id: serial().primaryKey().notNull(),
    linkId: integer("link_id").notNull(),
    companyId: integer("company_id").notNull(),
    effectiveFrom: date("effective_from").notNull(),
    targetBales: numeric("target_bales", { precision: 12, scale: 2 }),
    createdBy: varchar("created_by", { length: 255 }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    index("factory_worker_production_link_target_lookup_idx").using(
      "btree",
      table.companyId,
      table.linkId,
      table.effectiveFrom.desc().nullsFirst()
    ),
    foreignKey({
      columns: [table.linkId],
      foreignColumns: [factoryWorkerProductionLinks.id],
      name: "factory_worker_production_link_target_defaults_link_id_fkey",
    }).onDelete("cascade"),
    unique("factory_worker_production_link_target_unique").on(table.linkId, table.effectiveFrom),
    check(
      "factory_worker_production_link_target_nonnegative",
      sql`(target_bales IS NULL) OR (target_bales >= (0)::numeric)`
    ),
  ]
);

export const employeeAttendance = pgTable(
  "employee_attendance",
  {
    id: serial().primaryKey().notNull(),
    companyId: integer("company_id").notNull(),
    employeeId: integer("employee_id").notNull(),
    attendanceDate: date("attendance_date").notNull(),
    status: varchar({ length: 20 }).default("Present").notNull(),
    notes: text(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    manualEditAt: timestamp("manual_edit_at", { withTimezone: true }),
  },
  (table) => [
    index("employee_attendance_company_date_idx").using("btree", table.companyId, table.attendanceDate),
    foreignKey({
      columns: [table.employeeId],
      foreignColumns: [employees.id],
      name: "employee_attendance_employee_id_fkey",
    }),
    foreignKey({
      columns: [table.companyId],
      foreignColumns: [companies.id],
      name: "employee_attendance_company_id_fkey",
    }).onDelete("restrict"),
    unique("employee_attendance_unique").on(table.employeeId, table.attendanceDate),
  ]
);

export const factoryProductionPlans = pgTable(
  "factory_production_plans",
  {
    id: serial().primaryKey().notNull(),
    companyId: integer("company_id").notNull(),
    planDate: date("plan_date").notNull(),
    categoryIds: text("category_ids").default("[]").notNull(),
    notes: text(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.companyId],
      foreignColumns: [companies.id],
      name: "factory_production_plans_company_id_fkey",
    }).onDelete("restrict"),
    unique("factory_production_plans_company_id_plan_date_key").on(table.companyId, table.planDate),
  ]
);

export const factoryProductionPositionPlanEntries = pgTable(
  "factory_production_position_plan_entries",
  {
    id: serial().primaryKey().notNull(),
    planId: integer("plan_id").notNull(),
    companyId: integer("company_id").notNull(),
    positionId: integer("position_id").notNull(),
    positionNameSnapshot: text("position_name_snapshot").notNull(),
    targetBales: integer("target_bales").default(0).notNull(),
    bonusPerExtraBale: numeric("bonus_per_extra_bale", { precision: 20, scale: 4 })
      .default(sql`0`)
      .notNull(),
    bonusEnabled: boolean("bonus_enabled").default(false).notNull(),
    memberSnapshot: jsonb("member_snapshot").default([]).notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    index("factory_production_position_plan_entries_company_position_idx").using(
      "btree",
      table.companyId,
      table.positionId
    ),
    uniqueIndex("factory_production_position_plan_entries_plan_position_unique").using(
      "btree",
      table.planId,
      table.positionId
    ),
    foreignKey({
      columns: [table.planId],
      foreignColumns: [factoryProductionPlans.id],
      name: "factory_production_position_plan_entries_plan_id_fkey",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.positionId],
      foreignColumns: [factoryProductionPositions.id],
      name: "factory_production_position_plan_entries_position_id_fkey",
    }).onDelete("restrict"),
  ]
);
