import { z } from "zod";
import { insertEmployeeSchema } from "@shared/schema";

import { toIsoLocalDate } from "@/lib/format/dates";
import { payrollText } from "@/i18n/catalog/payroll";

// Messages are functions so that they follow the language in use when the form is checked.
export const depositSchema = z.object({
  amount: z.string().min(1, { error: () => payrollText("payroll.amountRequired") }),
  date: z.string().min(1, { error: () => payrollText("payroll.dateRequired") }),
  notes: z.string().optional(),
});

export const withdrawalSchema = z.object({
  currency: z.enum(["USD", "ZMW"]).optional(),
  exchangeRate: z.string().optional(),
  amount: z.string().min(1, { error: () => payrollText("payroll.amountRequired") }),
  paymentAccountType: z.enum(["bank", "cash"]),
  paymentAccountId: z.string().min(1, { error: () => payrollText("payroll.paymentAccountRequired") }),
  date: z.string().min(1, { error: () => payrollText("payroll.dateRequired") }),
  notes: z.string().optional(),
});

export const bulkPaymentSchema = z.object({
  currency: z.enum(["USD", "ZMW"]).optional(),
  exchangeRate: z.string().optional(),
  paymentAccountType: z.enum(["bank", "cash"]),
  paymentAccountId: z.string().min(1, { error: () => payrollText("payroll.paymentAccountRequired") }),
  date: z.string().min(1, { error: () => payrollText("payroll.dateRequired") }),
  notes: z.string().optional(),
});

export const salaryAdvanceSchema = z
  .object({
    employeeId: z.string().min(1, { error: () => payrollText("payroll.employeeRequired") }),
    amount: z
      .string()
      .min(1, { error: () => payrollText("payroll.amountRequired") })
      .refine((val) => !isNaN(parseFloat(val)) && parseFloat(val) > 0, {
        error: () => payrollText("payroll.amountPositive"),
      }),
    advanceDate: z.date({
      error: () => payrollText("payroll.advanceDateRequired"),
    }),
    cashAccountId: z.string().optional(),
    notes: z.string().optional(),
    isOpeningBalance: z.boolean().default(false),
  })
  .refine(
    (data) => {
      // Cash account is required only if NOT an opening balance
      if (!data.isOpeningBalance && !data.cashAccountId) {
        return false;
      }
      return true;
    },
    {
      error: () => payrollText("payroll.cashAccountIsRequired"),
      path: ["cashAccountId"],
    }
  );

export const deductionSchema = z.object({
  deductionAmount: z
    .string()
    .min(1, { error: () => payrollText("payroll.deductionAmountRequired") })
    .refine((val) => !isNaN(parseFloat(val)) && parseFloat(val) > 0, {
      error: () => payrollText("payroll.deductionAmountPositive"),
    }),
  payrollMonth: z
    .string()
    .min(1, { error: () => payrollText("payroll.payrollMonthRequired") })
    .regex(/^\d{4}-\d{2}$/, { error: () => payrollText("payroll.payrollMonthFormat") }),
});

export type DepositFormData = z.infer<typeof depositSchema>;
export type WithdrawalFormData = z.infer<typeof withdrawalSchema>;
export type BulkPaymentFormData = z.infer<typeof bulkPaymentSchema>;
export type SalaryAdvanceFormData = z.infer<typeof salaryAdvanceSchema>;
export type DeductionFormData = z.infer<typeof deductionSchema>;

export const workerFormSchema = z.object({
  salaryCurrency: z.enum(["USD", "ZMW"]).optional(),
  salaryExchangeRate: z.string().optional(),
  firstName: z.string().min(1, { error: () => payrollText("payroll.firstNameRequired") }),
  lastName: z.string().optional().default(""),
  code: z.string().optional(),
  monthlySalary: z.string().refine((val) => !isNaN(parseFloat(val)) && parseFloat(val) >= 0, {
    error: () => payrollText("payroll.monthlySalaryMinimum"),
  }),
  department: z.string().optional(),
  active: z.boolean().default(true),
});

export type WorkerFormData = z.infer<typeof workerFormSchema>;

// Employee form schema - omit companyId and employeeType since they're set in the mutation
export const employeeFormSchema = insertEmployeeSchema
  .omit({ companyId: true, employeeType: true, monthlySalaryZmw: true })
  .extend({
    salaryCurrency: z.enum(["USD", "ZMW"]).optional(),
    salaryExchangeRate: z.string().optional(),
    monthlySalary: z.string().refine((val) => !isNaN(parseFloat(val)) && parseFloat(val) >= 0, {
      error: () => payrollText("payroll.monthlySalaryMinimum"),
    }),
    openingBalance: z.string().optional(),
    employeeGroupId: z.string().optional(),
    salesBonusPct: z.string().optional(),
    salesBonusPctSourceCompanyId: z.string().optional(),
    salesBonusPctLocationId: z.string().optional(),
    balesBonusRate: z.string().optional(),
  });

export type EmployeeFormData = z.infer<typeof employeeFormSchema>;

export interface SalaryAdvance {
  id: number;
  companyId: number;
  employeeId: number;
  employeeCode: string;
  employeeName: string;
  advanceDate: string;
  amount: string;
  remainingBalance: string;
  fullyPaid: boolean;
  isOpeningBalance?: boolean;
  voucherId?: number;
  notes?: string;
  createdAt: string;
}

export function getThisMonthRange() {
  const now = new Date();
  const start = toIsoLocalDate(new Date(now.getFullYear(), now.getMonth(), 1));
  const end = toIsoLocalDate(new Date(now.getFullYear(), now.getMonth() + 1, 0));
  return { start, end };
}

export const EMP_AVATAR_COLORS = [
  "bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-300",
  "bg-purple-100 text-purple-700 dark:bg-purple-900 dark:text-purple-300",
  "bg-success-soft text-success-soft-foreground",
  "bg-warning-soft text-warning-soft-foreground",
  "bg-destructive-soft text-destructive-soft-foreground",
  "bg-cyan-100 text-cyan-700 dark:bg-cyan-900 dark:text-cyan-300",
];
export function getEmpAvatarColor(name: string) {
  let hash = 0;
  for (const c of name) hash = c.charCodeAt(0) + ((hash << 5) - hash);
  return EMP_AVATAR_COLORS[Math.abs(hash) % EMP_AVATAR_COLORS.length];
}
export function getEmpInitials(firstName: string, lastName: string) {
  return `${firstName?.[0] || ""}${lastName?.[0] || ""}`.toUpperCase();
}
