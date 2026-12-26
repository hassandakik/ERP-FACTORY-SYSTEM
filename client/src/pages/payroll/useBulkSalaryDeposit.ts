import { useMemo, useState, type Dispatch, type SetStateAction } from "react";
import { useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { toIsoLocalDate } from "@/lib/format/dates";
import { API } from "@/lib/api/endpoints";
import type { PayrollActionEnv, PayrollEmployee, PayrollMutation } from "./payrollContracts";
import { payrollText } from "@/i18n/catalog/payroll";

/** The bulk salary deposit dialog: which employees are paid, and how much each. */
export interface BulkSalaryDepositController {
  bulkDepositDialogOpen: boolean;
  setBulkDepositDialogOpen: (open: boolean) => void;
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

export function useBulkSalaryDeposit(
  env: PayrollActionEnv,
  employeeStaff: PayrollEmployee[]
): { openBulkDeposit: () => void; controller: BulkSalaryDepositController } {
  const [bulkDepositDialogOpen, setBulkDepositDialogOpen] = useState(false);
  const [bulkDepositSelections, setBulkDepositSelections] = useState<Record<number, boolean>>({});
  const [bulkDepositAmounts, setBulkDepositAmounts] = useState<Record<number, string>>({});
  const [bulkDepositDate, setBulkDepositDate] = useState(toIsoLocalDate(new Date()));
  const [bulkDepositNotes, setBulkDepositNotes] = useState("");

  // The saved monthly salary is only the default deposit amount.
  const depositAmountFor = (employee: PayrollEmployee): string =>
    bulkDepositAmounts[employee.id] ?? employee.monthlySalary ?? "";

  const handleSelectAllEmployees = (checked: boolean | "indeterminate") => {
    if (checked) {
      const all: Record<number, boolean> = {};
      const amounts: Record<number, string> = { ...bulkDepositAmounts };
      employeeStaff.forEach((e) => {
        all[e.id] = true;
        if (amounts[e.id] === undefined) amounts[e.id] = e.monthlySalary ?? "";
      });
      setBulkDepositSelections(all);
      setBulkDepositAmounts(amounts);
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

  const bulkDepositMutation = useMutation({
    mutationFn: async () => {
      env.assertCanChangeRecords();
      const deposits = validSelectedEmployees.map((employee) => ({
        employeeId: employee.id,
        amount: depositAmountFor(employee),
      }));
      return env.apiRequest("POST", "/api/payroll/bulk-deposit-employees", {
        deposits,
        date: bulkDepositDate,
        notes: bulkDepositNotes || "",
      });
    },
    onSuccess: () => {
      env.toast(depositSavedMessage(validSelectedEmployees));
      void queryClient.invalidateQueries({ queryKey: [API.employees.list.path, env.companyId] });
      setBulkDepositDialogOpen(false);
      setBulkDepositSelections({});
      setBulkDepositAmounts({});
    },
    onError: env.showError(payrollText("payroll.saveFailed")),
  });

  return {
    openBulkDeposit: () => {
      setBulkDepositSelections({});
      setBulkDepositAmounts({});
      setBulkDepositDialogOpen(true);
    },
    controller: {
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
