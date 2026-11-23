// Extracted from ./workers-payroll.ts
import { pgTable, text, varchar, serial, integer, decimal, date, timestamp, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";
import { ledgerAccounts } from "../accounting";

// ─── Factory Payrolls ─────────────────────────────────────────────────────────
export const factoryPayrolls = pgTable(
  "factory_payrolls",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    workerId: integer("worker_id").notNull(),
    periodStart: date("period_start").notNull(),
    periodEnd: date("period_end").notNull(),
    baseSalary: decimal("base_salary", { precision: 20, scale: 2 }).default("0"),
    baleEarnings: decimal("bale_earnings", { precision: 20, scale: 2 }).default("0"),
    kgEarnings: decimal("kg_earnings", { precision: 20, scale: 2 }).default("0"),
    overtimePay: decimal("overtime_pay", { precision: 20, scale: 2 }).default("0"),
    bonuses: decimal("bonuses", { precision: 20, scale: 2 }).default("0"),
    transport: decimal("transport", { precision: 20, scale: 2 }).default("0"),
    deductions: decimal("deductions", { precision: 20, scale: 2 }).default("0"),
    advances: decimal("advances", { precision: 20, scale: 2 }).default("0"),
    netSalary: decimal("net_salary", { precision: 20, scale: 2 }).default("0"),
    balesCount: integer("bales_count").default(0),
    kgProcessed: decimal("kg_processed", { precision: 15, scale: 3 }).default("0"),
    overtimeHours: decimal("overtime_hours", { precision: 10, scale: 2 }).default("0"),
    totalWorkingDays: integer("total_working_days").default(0),
    presentDays: decimal("present_days", { precision: 10, scale: 1 }).default("0"),
    absentDays: decimal("absent_days", { precision: 10, scale: 1 }).default("0"),
    notes: text("notes"),
    status: varchar("status", { length: 30 }).notNull().default("DRAFT"),
    cashAccountId: integer("cash_account_id").references(() => ledgerAccounts.id, { onDelete: "restrict" }),
    paidAt: timestamp("paid_at"),
    generatedAt: timestamp("generated_at").notNull().defaultNow(),
    approvedAt: timestamp("approved_at"),
    approvedBy: integer("approved_by"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    companyIdx: index("factory_payrolls_company_idx").on(t.companyId),
    workerIdx: index("factory_payrolls_worker_idx").on(t.workerId),
    periodIdx: index("factory_payrolls_period_idx").on(t.periodStart, t.periodEnd),
  })
);

export const insertFactoryPayrollSchema = createInsertSchema(factoryPayrolls).omit({
  id: true,
  createdAt: true,
});

export type InsertFactoryPayroll = z.infer<typeof insertFactoryPayrollSchema>;

export type FactoryPayroll = typeof factoryPayrolls.$inferSelect;

// ─── Factory Worker Documents ─────────────────────────────────────────────────
export const factoryWorkerDocuments = pgTable(
  "factory_worker_documents",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").notNull(),
    workerId: integer("worker_id").notNull(),
    fileName: text("file_name").notNull(),
    originalName: text("original_name").notNull(),
    fileUrl: text("file_url").notNull(),
    fileType: text("file_type"),
    fileSize: integer("file_size"),
    fileData: text("file_data"),
    uploadedAt: timestamp("uploaded_at").defaultNow(),
  },
  (t) => ({
    companyIdx: index("factory_worker_documents_company_idx").on(t.companyId),
  })
);

export type FactoryWorkerDocument = typeof factoryWorkerDocuments.$inferSelect;
