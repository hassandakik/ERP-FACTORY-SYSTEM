import { usePositionStatement } from "@/hooks/use-position-statement";
import { AdvancesTab } from "./AdvancesTab";
import { EmployeeStatementDialog } from "./EmployeeStatementDialog";
import { EmployeeHeaderActions } from "./EmployeeHeaderActions";
import { EmployeesTab } from "./EmployeesTab";
import { PayrollView } from "./PayrollView";
import { useEmployeeStatement } from "./useEmployeeStatement";
import { usePayrollActionEnv } from "./usePayrollActionEnv";
import { usePayrollDirectory } from "./usePayrollData";
import { usePayrollEmployeesFeature } from "./usePayrollEmployeesFeature";
import { usePayrollWorkersFeature } from "./usePayrollWorkersFeature";
import { WorkersTab } from "./WorkersTab";

/**
 * ERP Payroll composition root: one shared read model (the directory), one write
 * environment, and the Employees and Workers features built on them.
 */
export default function Payroll() {
  const env = usePayrollActionEnv();
  const directory = usePayrollDirectory();
  const statement = useEmployeeStatement(env.companyId);
  usePositionStatement(
    directory.selectedCompany?.id,
    [...directory.employeeStaff, ...directory.workerStaff],
    statement.openStatement
  );
  const employees = usePayrollEmployeesFeature(env, directory, statement.openStatement);
  const workers = usePayrollWorkersFeature(env, directory, statement.openStatement);

  return (
    <PayrollView
      employeesTab={<EmployeesTab {...employees.tabProps} />}
      workersTab={<WorkersTab {...workers.tabProps} />}
      advancesTab={<AdvancesTab cashAccounts={directory.cashAccounts} />}
      employeeActions={<EmployeeHeaderActions {...employees.tabProps} />}
      dialogs={
        <>
          {employees.dialogs}
          {workers.dialogs}
          <EmployeeStatementDialog {...statement.dialogProps} />
        </>
      }
    />
  );
}
