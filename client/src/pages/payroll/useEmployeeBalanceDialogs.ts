import { useState } from "react";
import { useForm } from "react-hook-form";
import type { Employee } from "@shared/schema";
import { zodResolver } from "@/lib/form-resolver";
import { toIsoLocalDate } from "@/lib/format/dates";
import { API } from "@/lib/api/endpoints";
import type { DepositDialogProps } from "./DepositDialog";
import type { PayrollActionEnv } from "./payrollContracts";
import type { PayrollDirectory } from "./usePayrollData";
import { type DepositFormData, depositSchema, type WithdrawalFormData, withdrawalSchema } from "./payrollSchemas";
import type { WithdrawalDialogProps } from "./WithdrawalDialog";
import { usePayrollSaveAction } from "./usePayrollSaveAction";
import { payrollText as t, payrollText } from "@/i18n/catalog/payroll";
import { refreshLists } from "@/lib/refreshGroups";

export interface EmployeeBalanceController {
  openDeposit: (employee: Employee) => void;
  openWithdrawal: (employee: Employee) => void;
  depositDialogProps: DepositDialogProps;
  withdrawalDialogProps: WithdrawalDialogProps;
}

/** The account is always chosen afresh, never carried over from the previous withdrawal. */
const blankWithdrawal = (): Partial<WithdrawalFormData> => ({
  amount: "",
  paymentAccountType: "cash",
  paymentAccountId: "",
  date: toIsoLocalDate(new Date()),
  notes: "",
});

async function sendDeposit(env: PayrollActionEnv, employee: Employee | null, data: DepositFormData) {
  env.assertCanChangeRecords();
  if (!employee) throw new Error(payrollText("payroll.noEmployeeSelected"));
  return env.apiRequest("POST", "/api/payroll/deposit-employee", {
    employeeId: employee.id,
    amount: data.amount,
    date: data.date,
    notes: data.notes || "",
  });
}

/** Single-employee salary deposit and withdrawal against the employee's balance account. */
export function useEmployeeBalanceDialogs(
  env: PayrollActionEnv,
  directory: Pick<PayrollDirectory, "cashAccounts" | "bankAccounts" | "bankAccountsLoading">
): EmployeeBalanceController {
  const [selectedEmployee, setSelectedEmployee] = useState<Employee | null>(null);
  const [depositDialogOpen, setDepositDialogOpen] = useState(false);
  const [withdrawalDialogOpen, setWithdrawalDialogOpen] = useState(false);
  const depositForm = useForm<DepositFormData>({ resolver: zodResolver(depositSchema) });
  const withdrawalForm = useForm<WithdrawalFormData>({ resolver: zodResolver(withdrawalSchema) });

  const invalidateEmployee = () => {
    refreshLists([
      [API.employees.list.path, env.companyId],
      ["/api/accounts/employee", selectedEmployee?.id],
    ]);
  };

  const depositMutation = usePayrollSaveAction({
    mutationFn: (data: DepositFormData) => sendDeposit(env, selectedEmployee, data),
    success: { title: t("payroll.saved"), description: t("payroll.depositRecorded") },
    onSaved: () => {
      invalidateEmployee();
      setDepositDialogOpen(false);
      depositForm.reset();
    },
    errorTitle: payrollText("payroll.saveFailed"),
  });

  const withdrawalMutation = usePayrollSaveAction({
    mutationFn: async (data: WithdrawalFormData) => {
      env.assertCanChangeRecords();
      if (!selectedEmployee) throw new Error(payrollText("payroll.noEmployeeSelected"));
      return await env.apiRequest("POST", "/api/payroll/withdraw-employee", {
        employeeId: selectedEmployee.id,
        amount: data.amount,
        currency: data.currency,
        exchangeRate: data.exchangeRate,
        paymentAccountType: data.paymentAccountType,
        paymentAccountId: data.paymentAccountId,
        date: data.date,
        notes: data.notes || "",
      });
    },
    success: { title: t("payroll.saved"), description: t("payroll.withdrawalRecorded") },
    onSaved: () => {
      invalidateEmployee();
      setWithdrawalDialogOpen(false);
      withdrawalForm.reset();
    },
    errorTitle: payrollText("payroll.saveFailed"),
  });

  return {
    openDeposit: (employee) => {
      setSelectedEmployee(employee);
      depositForm.reset({ amount: employee.monthlySalary || "", date: toIsoLocalDate(new Date()), notes: "" });
      setDepositDialogOpen(true);
    },
    openWithdrawal: (employee) => {
      setSelectedEmployee(employee);
      withdrawalForm.reset(blankWithdrawal());
      setWithdrawalDialogOpen(true);
    },
    depositDialogProps: {
      open: depositDialogOpen,
      onOpenChange: setDepositDialogOpen,
      selectedEmployee,
      form: depositForm,
      mutation: depositMutation,
    },
    withdrawalDialogProps: {
      open: withdrawalDialogOpen,
      onOpenChange: setWithdrawalDialogOpen,
      selectedEmployee,
      form: withdrawalForm,
      mutation: withdrawalMutation,
      cashAccounts: directory.cashAccounts,
      bankAccounts: directory.bankAccounts,
      bankAccountsLoading: directory.bankAccountsLoading,
    },
  };
}
