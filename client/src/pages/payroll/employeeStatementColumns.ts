import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import type { EmployeeTransaction } from "./payrollTypes";
import { payrollText } from "@/i18n/catalog/payroll";

const text = (value: string | null | undefined) => (value && value.trim() ? value.trim() : null);

/*
 * The Payroll employee statement reads every line of the employee's
 * complete-history snapshot before it offers rules. Date, Type and Particulars
 * narrow the lines on screen only: the summary cards, the opening balance, the
 * Debit/Credit totals and the current balance keep the whole statement. Debit
 * and Credit are money and are never facets.
 */
export const employeeStatementColumns = defineLoadedTableColumns(
  ["date", "type", "particulars"] as const,
  {
    get date() {
      return payrollText("payroll.date");
    },
    get type() {
      return payrollText("payroll.type");
    },
    get particulars() {
      return payrollText("payroll.particulars");
    },
  },
  { date: "date", type: "text", particulars: "text" },
  {
    date: (row: EmployeeTransaction) => text(row.date)?.slice(0, 10) ?? null,
    type: (row: EmployeeTransaction) => text(row.voucherType),
    particulars: (row: EmployeeTransaction) =>
      text(row.narration) ?? text(row.voucherDescription) ?? text(row.description),
  }
);
