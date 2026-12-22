import { date, foreignKey, index, integer, jsonb, pgTable, serial, text, timestamp, unique } from "drizzle-orm/pg-core";
import { companies, locations } from "../common";
import { employees } from "../erp/parties";
import { factoryWorkers } from "./workers-payroll";
import type { MachineDayApproval } from "../../factoryMachineAttendanceContract";

export const factoryAttendanceShiftDays = pgTable(
  "factory_attendance_shift_days",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    companyType: text("company_type").notNull(),
    workerId: integer("worker_id"),
    employeeId: integer("employee_id"),
    employeeType: text("employee_type").notNull().default("Employee"),
    workDate: date("work_date").notNull(),
    locationId: integer("location_id").notNull(),
    timezone: text("timezone").notNull(),
    shiftName: text("shift_name").notNull(),
    dayKind: text("day_kind").notNull(),
    startMinute: integer("start_minute").notNull(),
    endMinute: integer("end_minute").notNull(),
    graceMinutes: integer("grace_minutes").notNull().default(0),
    breakMinutes: integer("break_minutes").notNull().default(0),
    halfDayMinutes: integer("half_day_minutes").notNull().default(0),
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    approvedBy: text("approved_by"),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    approval: jsonb("approval").$type<MachineDayApproval>(),
  },
  (t) => [
    foreignKey({
      name: "fasd_company_fk",
      columns: [t.companyId, t.companyType],
      foreignColumns: [companies.id, companies.companyType],
    }).onDelete("restrict"),
    foreignKey({
      name: "fasd_location_fk",
      columns: [t.companyId, t.locationId],
      foreignColumns: [locations.companyId, locations.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fasd_worker_fk",
      columns: [t.companyId, t.workerId],
      foreignColumns: [factoryWorkers.companyId, factoryWorkers.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fasd_employee_fk",
      columns: [t.companyId, t.employeeId, t.employeeType],
      foreignColumns: [employees.companyId, employees.id, employees.employeeType],
    }).onDelete("restrict"),
    unique("fasd_worker_day_uq").on(t.companyId, t.workerId, t.workDate),
    unique("fasd_employee_day_uq").on(t.companyId, t.employeeId, t.workDate),
    index("fasd_company_date_idx").on(t.companyId, t.workDate),
  ]
);
export type FactoryAttendanceShiftDay = typeof factoryAttendanceShiftDays.$inferSelect;
