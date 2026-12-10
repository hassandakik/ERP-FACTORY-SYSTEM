import { AdvancesTab } from "./payroll/AdvancesTab";
import { EmployeeStatementDialog } from "./payroll/EmployeeStatementDialog";
import { EmployeesTab } from "./payroll/EmployeesTab";
import { PayrollView } from "./payroll/PayrollView";
import { useEmployeeStatement } from "./payroll/useEmployeeStatement";
import { usePayrollActionEnv } from "./payroll/usePayrollActionEnv";
import { usePayrollDirectory } from "./payroll/usePayrollData";
import { usePayrollEmployeesFeature } from "./payroll/usePayrollEmployeesFeature";
import { usePayrollWorkersFeature } from "./payroll/usePayrollWorkersFeature";
import { WorkersTab } from "./payroll/WorkersTab";

/**
 * ERP Payroll composition root: one shared read model (the directory), one write
 * environment, and the Employees and Workers features built on them.
 */
export default function Payroll() {
  const env = usePayrollActionEnv();
  const directory = usePayrollDirectory();
  const statement = useEmployeeStatement();
  const employees = usePayrollEmployeesFeature(env, directory, statement.openStatement);
  const workers = usePayrollWorkersFeature(env, directory, statement.openStatement);

  return (
    <PayrollView
      employeesTab={<EmployeesTab {...employees.tabProps} />}
      workersTab={<WorkersTab {...workers.tabProps} />}
      advancesTab={<AdvancesTab cashAccounts={directory.cashAccounts} />}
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
