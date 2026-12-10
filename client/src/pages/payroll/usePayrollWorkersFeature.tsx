import type { ReactNode } from "react";
import { BulkPaymentDialog } from "./BulkPaymentDialog";
import { WorkerDeductionDialog } from "./PayrollDialogs";
import type { PayrollActionEnv, StatementEmployee } from "./payrollContracts";
import type { PayrollDirectory } from "./usePayrollData";
import { useWorkerDeduction } from "./useWorkerDeduction";
import { useWorkerGroups } from "./useWorkerGroups";
import { useWorkerPayments } from "./useWorkerPayments";
import { useWorkerRecords } from "./useWorkerRecords";
import { WorkerDialogs } from "./WorkerDialogs";
import type { WorkersTabProps } from "./WorkersTab";

/**
 * The Workers half of ERP Payroll: worker pay selection and bulk payment, worker
 * records and groups, and pending deductions.
 */
export function usePayrollWorkersFeature(
  env: PayrollActionEnv,
  directory: PayrollDirectory,
  openStatement: (employee: StatementEmployee) => void
): { tabProps: WorkersTabProps; dialogs: ReactNode } {
  const payments = useWorkerPayments(env, directory);
  const records = useWorkerRecords(env);
  const groups = useWorkerGroups(env);
  const deduction = useWorkerDeduction(env);

  return {
    tabProps: {
      workerStaff: directory.workerStaff,
      workerGroups: directory.workerGroups,
      ungroupedWorkers: directory.ungroupedWorkers,
      payments: payments.selection,
      rowActions: {
        toggleWorker: payments.selection.toggleWorker,
        updateAmount: payments.selection.updateAmount,
        openStatement,
        openEditWorker: records.openEditWorker,
        openDeduction: deduction.openDeduction,
        deleteWorker: records.deleteWorker,
        assignWorkerToGroup: groups.actions.assignWorkerToGroup,
      },
      groupActions: groups.actions,
      onNewWorker: records.openNewWorker,
      canChangeExistingRecords: env.canChangeExistingRecords,
      canCreate: env.canCreate,
    },
    dialogs: (
      <>
        <WorkerDeductionDialog {...deduction.dialogProps} />
        <BulkPaymentDialog {...payments.bulkPaymentDialogProps} />
        <WorkerDialogs
          records={records.controller}
          groups={groups.controller}
          allWorkerGroups={directory.workerGroups}
          allWorkers={directory.workerStaff}
        />
      </>
    ),
  };
}
