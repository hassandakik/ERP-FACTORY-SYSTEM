import type { ReactNode } from "react";
import { PageHeader } from "@/components/PageHeader";
import { usePayrollSection } from "./payrollTabs";
import { PayrollTabs } from "./PayrollTabs";

/** ERP Payroll page layout: the URL-backed tabs, with each feature's dialogs rendered beside them. */
export function PayrollView({
  employeesTab,
  workersTab,
  advancesTab,
  dialogs,
}: {
  employeesTab: ReactNode;
  workersTab: ReactNode;
  advancesTab: ReactNode;
  dialogs?: ReactNode;
}) {
  const [selectedTab, setSelectedTab] = usePayrollSection();

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <PageHeader title="Payroll Management" />

      <div className="flex-1 overflow-y-auto p-4">
        <PayrollTabs
          selectedTab={selectedTab}
          setSelectedTab={setSelectedTab}
          employeesTab={employeesTab}
          workersTab={workersTab}
          advancesTab={advancesTab}
        />
        {dialogs}
      </div>
    </div>
  );
}
