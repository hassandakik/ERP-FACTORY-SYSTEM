import type { UseFormReturn } from "react-hook-form";
import { useFormDialogForm, useFormDialogValue } from "@/components/form-dialog/useFormDialogForm";
import { z } from "zod";
import { useMemo, useState, type Dispatch, type SetStateAction } from "react";
import { toIsoLocalDate } from "@/lib/format/dates";
import { API } from "@/lib/api/endpoints";
import type { PayrollActionEnv, PayrollEmployee, PayrollMutation } from "./payrollContracts";
import { usePayrollSaveAction } from "./usePayrollSaveAction";
import { payrollText } from "@/i18n/catalog/payroll";

/** The bulk salary deposit dialog: which employees are paid, and how much each. */
export interface BulkSalaryDepositController {
  bulkDepositDialogOpen: boolean;
  setBulkDepositDialogOpen: (open: boolean) => void;
  bulkDepositForm: UseFormReturn<BulkDepositForm>;
  bulkDepositDate: string;
  setBulkDepositDate: (date: string) => void;
  bulkDepositNotes: string;
  setBulkDepositNotes: (notes: string) => void;
  bulkDepositSelections: Record<number, boolean>;
  bulkDepositAmounts: Record<number, string>;
  setBulkDepositAmounts: Dispatch<SetStateAction<Record<number, string>>>;
  handleSelectAllEmployees: (checked: boolean | "indeterminate") => void;
  handleToggleEmployeeDeposit: (employeeId: number) => void;
  bulkDepositTotal: number;
  validSelectedEmployees: PayrollEmployee[];
  bulkDepositMutation: PayrollMutation;
}

/** How many employees were paid. */
const depositSavedMessage = (validSelectedEmployees: PayrollEmployee[]) => ({
  title: payrollText("payroll.saved"),
  description: payrollText("payroll.depositedSalaryForEmployees", { count: String(validSelectedEmployees.length) }),
});

const bulkDepositSchema = z.object({
  bulkDepositSelections: z.custom<Record<number, boolean>>(),
  bulkDepositAmounts: z.custom<Record<number, string>>(),
  bulkDepositDate: z.string(),
  bulkDepositNotes: z.string(),
});

type BulkDepositForm = z.input<typeof bulkDepositSchema>;

/** Employees without a typed amount start from their saved monthly salary. */
function withDefaultAmounts(typed: Record<number, string>, employees: PayrollEmployee[]) {
  const amounts = { ...typed };
  for (const e of employees) if (amounts[e.id] === undefined) amounts[e.id] = e.monthlySalary ?? "";
  return amounts;
}

type BulkDeposit = { employeeId: number; amount: string };

/** The saved monthly salary is only the default deposit amount. */
const depositsOf = (employees: PayrollEmployee[], amounts: Record<number, string>): BulkDeposit[] =>
  employees.map((e) => ({ employeeId: e.id, amount: amounts[e.id] ?? e.monthlySalary ?? "" }));

async function sendBulkDeposit(env: PayrollActionEnv, deposits: BulkDeposit[], date: string, notes: string) {
  env.assertCanChangeRecords();
  return env.apiRequest("POST", "/api/payroll/bulk-deposit-employees", { deposits, date, notes: notes || "" });
}

export function useBulkSalaryDeposit(
  env: PayrollActionEnv,
  employeeStaff: PayrollEmployee[]
): { openBulkDeposit: () => void; controller: BulkSalaryDepositController } {
  const [bulkDepositDialogOpen, setBulkDepositDialogOpen] = useState(false);
  const bulkDepositForm = useFormDialogForm(bulkDepositSchema, {
    bulkDepositSelections: {},
    bulkDepositAmounts: {},
    bulkDepositDate: toIsoLocalDate(new Date()),
    bulkDepositNotes: "",
  });
  const [bulkDepositSelections, setBulkDepositSelections] = useFormDialogValue(
    bulkDepositForm,
    "bulkDepositSelections"
  );
  const [bulkDepositAmounts, setBulkDepositAmounts] = useFormDialogValue(bulkDepositForm, "bulkDepositAmounts");
  const [bulkDepositDate, setBulkDepositDate] = useFormDialogValue(bulkDepositForm, "bulkDepositDate");
  const [bulkDepositNotes, setBulkDepositNotes] = useFormDialogValue(bulkDepositForm, "bulkDepositNotes");

  const handleSelectAllEmployees = (checked: boolean | "indeterminate") => {
    if (checked) {
      const all: Record<number, boolean> = {};
      for (const e of employeeStaff) all[e.id] = true;
      setBulkDepositSelections(all);
      setBulkDepositAmounts(withDefaultAmounts(bulkDepositAmounts, employeeStaff));
    } else {
      setBulkDepositSelections({});
    }
  };

  const handleToggleEmployeeDeposit = (id: number) => {
    const employee = employeeStaff.find((e) => e.id === id);
    setBulkDepositSelections((prev) => ({ ...prev, [id]: !prev[id] }));
    if (employee && bulkDepositAmounts[id] === undefined) {
      setBulkDepositAmounts((prev) => ({ ...prev, [id]: employee.monthlySalary ?? "" }));
    }
  };

  const validSelectedEmployees = useMemo(
    () =>
      employeeStaff.filter(
        (e) => bulkDepositSelections[e.id] && parseFloat(bulkDepositAmounts[e.id] ?? e.monthlySalary ?? "0") > 0
      ),
    [employeeStaff, bulkDepositSelections, bulkDepositAmounts]
  );

  const bulkDepositTotal = useMemo(
    () =>
      validSelectedEmployees.reduce(
        (sum, employee) => sum + parseFloat(bulkDepositAmounts[employee.id] ?? employee.monthlySalary ?? "0"),
        0
      ),
    [validSelectedEmployees, bulkDepositAmounts]
  );

  const bulkDepositMutation = usePayrollSaveAction({
    mutationFn: () =>
      sendBulkDeposit(env, depositsOf(validSelectedEmployees, bulkDepositAmounts), bulkDepositDate, bulkDepositNotes),
    invalidate: [[API.employees.list.path, env.companyId]],
    success: () => depositSavedMessage(validSelectedEmployees),
    onSaved: () => {
      setBulkDepositDialogOpen(false);
      setBulkDepositSelections({});
      setBulkDepositAmounts({});
    },
    errorTitle: payrollText("payroll.saveFailed"),
  });

  return {
    openBulkDeposit: () => {
      bulkDepositForm.reset({
        ...bulkDepositForm.getValues(),
        bulkDepositSelections: {},
        bulkDepositAmounts: {},
      });
      setBulkDepositDialogOpen(true);
    },
    controller: {
      bulkDepositForm,
      bulkDepositDialogOpen,
      setBulkDepositDialogOpen,
      bulkDepositDate,
      setBulkDepositDate,
      bulkDepositNotes,
      setBulkDepositNotes,
      bulkDepositSelections,
      bulkDepositAmounts,
      setBulkDepositAmounts,
      handleSelectAllEmployees,
      handleToggleEmployeeDeposit,
      bulkDepositTotal,
      validSelectedEmployees,
      bulkDepositMutation,
    },
  };
}
