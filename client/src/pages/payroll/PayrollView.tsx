import type { ReactNode } from "react";
import { QuietPageHeader } from "@/components/QuietPageHeader";
import { BLUE_HEAD_CLASS } from "@/components/pageLook";
import { cn } from "@/lib/utils";
import { usePayrollSection } from "./payrollTabs";
import { PayrollTabs } from "./PayrollTabs";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";

/** ERP Payroll page layout: the URL-backed tabs, with each feature's dialogs rendered beside them. */
export function PayrollView({
  employeesTab,
  workersTab,
  advancesTab,
  employeeActions,
  dialogs,
}: {
  employeesTab: ReactNode;
  workersTab: ReactNode;
  advancesTab: ReactNode;
  /** Heading buttons of the Employees tab. */
  employeeActions?: ReactNode;
  dialogs?: ReactNode;
}) {
  const { t } = useModuleTranslation(payrollCatalog);
  const [selectedTab, setSelectedTab] = usePayrollSection();

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className={cn("flex-1 overflow-y-auto p-4", BLUE_HEAD_CLASS)}>
        <QuietPageHeader title={t("payroll.payrollTitle")} subtitle={t("payroll.payrollSubtitle")}>
          {selectedTab === "employees" && employeeActions}
        </QuietPageHeader>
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
