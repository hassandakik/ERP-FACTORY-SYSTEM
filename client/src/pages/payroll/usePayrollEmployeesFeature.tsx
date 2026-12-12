import type { ReactNode } from "react";
import { BonusDialog } from "./BonusDialog";
import { BulkDialogs } from "./BulkDialogs";
import { DepositDialog } from "./DepositDialog";
import { EditEmployeeDialog } from "./EditEmployeeDialog";
import { EmployeeCrudDialogs } from "./EmployeeCrudDialogs";
import type { EmployeesTabProps } from "./EmployeesTabTypes";
import type { PayrollActionEnv, StatementEmployee } from "./payrollContracts";
import { useBulkBonus } from "./useBulkBonus";
import { useBulkSalaryDeposit } from "./useBulkSalaryDeposit";
import { useBulkWithdrawal } from "./useBulkWithdrawal";
import { useEmployeeBalanceDialogs } from "./useEmployeeBalanceDialogs";
import { useEmployeeBonusDialog, usePendingBonuses } from "./useEmployeeBonusDialog";
import { useEmployeeGroups } from "./useEmployeeGroups";
import { useEmployeeListFilter } from "./useEmployeeListFilter";
import { useEmployeeRecords } from "./useEmployeeRecords";
import type { PayrollDirectory } from "./usePayrollData";
import { WithdrawalDialog } from "./WithdrawalDialog";

/**
 * The Employees half of ERP Payroll: composes the employee feature hooks into the
 * Employees tab's actions and the dialogs they open.
 */
export function usePayrollEmployeesFeature(
  env: PayrollActionEnv,
  directory: PayrollDirectory,
  openStatement: (employee: StatementEmployee) => void
): { tabProps: EmployeesTabProps; dialogs: ReactNode } {
  const { employeeStaff } = directory;
  const filter = useEmployeeListFilter(employeeStaff);
  const pending = usePendingBonuses();
  const balance = useEmployeeBalanceDialogs(env, directory);
  const bonus = useEmployeeBonusDialog(env, directory, pending);
  const bulkDeposit = useBulkSalaryDeposit(env, employeeStaff);
  const bulkWithdrawal = useBulkWithdrawal(env);
  const bulkBonus = useBulkBonus(env, employeeStaff, pending);
  const records = useEmployeeRecords(env, directory);
  const groups = useEmployeeGroups(env);

  return {
    tabProps: {
      employeeStaff,
      filter,
      employeeGroups: directory.employeeGroups,
      pendingBonusCount: Object.keys(pending.pendingBonuses).length,
      actions: {
        openCreateEmployee: records.openCreateEmployee,
        openCreateGroup: groups.openCreateGroup,
        openGroupMembers: groups.openGroupMembers,
        openBulkDeposit: bulkDeposit.openBulkDeposit,
        openBulkBonus: bulkBonus.openBulkBonus,
        openBulkWithdrawal: bulkWithdrawal.openBulkWithdrawal,
        openStatement,
        openDeposit: balance.openDeposit,
        openBonus: bonus.openBonus,
        openWithdrawal: balance.openWithdrawal,
        openEditEmployee: records.openEditEmployee,
        deleteEmployee: records.deleteEmployee,
      },
      canChangeExistingRecords: env.canChangeExistingRecords,
      canCreate: env.canCreate,
    },
    dialogs: (
      <>
        <BulkDialogs
          deposit={bulkDeposit.controller}
          withdrawal={bulkWithdrawal.controller}
          bonus={bulkBonus.controller}
          employeeStaff={employeeStaff}
          cashAccounts={directory.cashAccounts}
          bankAccounts={directory.bankAccounts}
          locations={directory.locations}
          allCompanyLocations={directory.allCompanyLocations}
        />
        <DepositDialog {...balance.depositDialogProps} />
        <WithdrawalDialog {...balance.withdrawalDialogProps} />
        <BonusDialog {...bonus.dialogProps} />
        <EditEmployeeDialog {...records.editDialogProps} />
        <EmployeeCrudDialogs
          records={records.create}
          groups={groups.controller}
          employeeGroups={directory.employeeGroups}
          employeeStaff={employeeStaff}
        />
      </>
    ),
  };
}
