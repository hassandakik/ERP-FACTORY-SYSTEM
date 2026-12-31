import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { companies } from "../common";
import { vouchers } from "./vouchers";
import type { SplitVoucherInput, SplitVoucherPeriod } from "../../splitVoucherSchedule";

export const splitVoucherPlans = pgTable(
  "split_voucher_plans",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    requestId: text("request_id").notNull(),
    input: jsonb("input").$type<SplitVoucherInput>().notNull(),
    periods: jsonb("periods").$type<SplitVoucherPeriod[]>().notNull(),
    upfrontVoucherId: integer("upfront_voucher_id").references(() => vouchers.id, { onDelete: "restrict" }),
    upfrontFingerprint: text("upfront_fingerprint"),
    nextRunDate: date("next_run_date"),
    cancelled: boolean("cancelled").notNull().default(false),
    lastError: text("last_error"),
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    companyRequestUnique: uniqueIndex("split_voucher_plans_company_request_unique").on(
      table.companyId,
      table.requestId
    ),
    dueIdx: index("split_voucher_plans_due_idx").on(table.cancelled, table.nextRunDate),
  })
);
export type SplitVoucherPlan = typeof splitVoucherPlans.$inferSelect;
