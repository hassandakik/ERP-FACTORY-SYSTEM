import { labelSet } from "@/i18n/labelSet";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import type { RepaymentRecord } from "../types";
import { factoryPayrollText } from "@/i18n/catalog/factory-payroll";

const day = (value: string | null | undefined) =>
  value && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null;

/**
 * Worker advance repayments, read as the complete structured page chain.
 * Amount Paid is money and is never offered; the KPI cards and the export
 * keep every repayment of the worker selection.
 */
export const repaymentColumns = defineLoadedTableColumns(
  ["worker", "loanDate", "repaymentDate", "cashAccount", "notes"] as const,
  labelSet(
    {
      worker: "factory-payroll.worker",
      loanDate: "factory-payroll.loanDate",
      repaymentDate: "factory-payroll.repaymentDate",
      cashAccount: "factory-payroll.cashAccount",
      notes: "factory-payroll.notes",
    },
    factoryPayrollText
  ),
  { worker: "text", loanDate: "date", repaymentDate: "date", cashAccount: "text", notes: "text" },
  {
    worker: (row: RepaymentRecord) => row.workerName || null,
    loanDate: (row: RepaymentRecord) => day(row.advanceDate),
    repaymentDate: (row: RepaymentRecord) => day(row.repaymentDate),
    cashAccount: (row: RepaymentRecord) => row.cashAccountName || null,
    notes: (row: RepaymentRecord) => row.notes || null,
  }
);
