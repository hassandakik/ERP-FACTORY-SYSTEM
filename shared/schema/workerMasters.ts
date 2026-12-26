import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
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
import { employees } from "./erp/parties";
import { factoryWorkers } from "./factory/workers-payroll";

/**
 * The one worker master over the ERP (`employees`) and Factory
 * (`factory_workers`) forks (migration 0113, docs/engineering/single-masters.md).
 *
 * One row per fork row, kept in sync by the database: application code only
 * reads it. Pay rates, balances and documents stay on the forks.
 */
export const workerMasters = pgTable(
  "worker_masters",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    sourceKind: varchar("source_kind", { length: 10 }).notNull().$type<"erp" | "factory">(),
    erpEmployeeId: integer("erp_employee_id").references(() => employees.id, {
      onDelete: "cascade",
      onUpdate: "cascade",
    }),
    factoryWorkerId: integer("factory_worker_id").references(() => factoryWorkers.id, {
      onDelete: "cascade",
      onUpdate: "cascade",
    }),
    code: text("code"),
    /** ERP: first name, a space, last name. Factory: the full name. */
    displayName: text("display_name").notNull(),
    phone: text("phone"),
    department: text("department"),
    isActive: boolean("is_active").notNull().default(true),
    joinedOn: date("joined_on"),
    deletedAt: timestamp("deleted_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("worker_masters_company_idx").on(t.companyId),
    unique("worker_masters_erp_employee_unique").on(t.erpEmployeeId),
    unique("worker_masters_factory_worker_unique").on(t.factoryWorkerId),
    check(
      "worker_masters_one_fork",
      sql`(source_kind = 'erp' AND erp_employee_id IS NOT NULL AND factory_worker_id IS NULL) OR (source_kind = 'factory' AND factory_worker_id IS NOT NULL AND erp_employee_id IS NULL)`
    ),
  ]
);

export type WorkerMaster = typeof workerMasters.$inferSelect;
