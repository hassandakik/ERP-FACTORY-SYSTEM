import { Suspense } from "react";
import { lazyRetry } from "@/lib/lazyRetry";
import { useQuery } from "@tanstack/react-query";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { PeopleHubTabStrip } from "@/pages/factory/people/PeopleHubTabStrip";
import { Users, DollarSign, CalendarDays, Banknote, Gift, ArrowDownCircle } from "lucide-react";
import FactoryEmployees from "@/pages/factory/employees/FactoryEmployees";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { RestrictedTabsState } from "@/components/RestrictedTabsState";
import { useHubQueryState } from "@/hooks/use-hub-query-state";
import type { FactoryMyAccess } from "@shared/apiTypes";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { API } from "@/lib/api/endpoints";
import { employeesHubTabImports } from "./employeesHubTabImports";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog, factoryPayrollText } from "@/i18n/catalog/factory-payroll";

const FactoryEmployeePayrollTab = lazyRetry(employeesHubTabImports.payroll);
const FactoryEmployeeAttendanceTab = lazyRetry(employeesHubTabImports.attendance);
const FactoryEmployeeAdvancesTab = lazyRetry(employeesHubTabImports.advances);
const FactoryEmployeeBonusesTab = lazyRetry(employeesHubTabImports.bonuses);
const FactoryEmployeeWithdrawalsTab = lazyRetry(employeesHubTabImports.withdrawals);

type TabValue = "employees" | "payroll" | "attendance" | "advances" | "bonuses" | "withdrawals";

const TAB_PANELS: Record<TabValue, React.ComponentType> = {
  employees: FactoryEmployees,
  payroll: FactoryEmployeePayrollTab,
  attendance: FactoryEmployeeAttendanceTab,
  advances: FactoryEmployeeAdvancesTab,
  bonuses: FactoryEmployeeBonusesTab,
  withdrawals: FactoryEmployeeWithdrawalsTab,
};

const TAB_OPTIONS: { value: TabValue; label: string; icon: React.ElementType; hiddenKey: string }[] = [
  {
    value: "employees",
    get label() {
      return factoryPayrollText("factory-payroll.employees3");
    },
    icon: Users,
    hiddenKey: "hide_tab_employees_employees",
  },
  {
    value: "payroll",
    get label() {
      return factoryPayrollText("factory-payroll.payroll");
    },
    icon: DollarSign,
    hiddenKey: "hide_tab_employees_payroll",
  },
  {
    value: "attendance",
    get label() {
      return factoryPayrollText("factory-payroll.attendance");
    },
    icon: CalendarDays,
    hiddenKey: "hide_tab_employees_attendance",
  },
  {
    value: "advances",
    get label() {
      return factoryPayrollText("factory-payroll.advances");
    },
    icon: Banknote,
    hiddenKey: "hide_tab_employees_advances",
  },
  {
    value: "bonuses",
    get label() {
      return factoryPayrollText("factory-payroll.bonuses");
    },
    icon: Gift,
    hiddenKey: "hide_tab_employees_bonuses",
  },
  {
    value: "withdrawals",
    get label() {
      return factoryPayrollText("factory-payroll.withdrawals");
    },
    icon: ArrowDownCircle,
    hiddenKey: "hide_tab_employees_withdrawals",
  },
];

export default function FactoryEmployeesHub() {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  const { selectedCompany } = useCompany();
  const { data: myAccess } = useQuery<FactoryMyAccess>({
    queryKey: companyQueryKey(API.factory.myAccess.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
    staleTime: 5 * 60000,
  });
  const hiddenTabs =
    myAccess?.companyId === selectedCompany?.id && myAccess?.hasFactoryAccess === true
      ? myAccess.hiddenCostFields
      : TAB_OPTIONS.map((tab) => tab.hiddenKey);
  const visibleOptions = TAB_OPTIONS.filter((option) => !hiddenTabs.includes(option.hiddenKey));
  const visibleValues = visibleOptions.map((option) => option.value);
  const defaultValue: TabValue = visibleValues[0] ?? "employees";

  const accessReady = myAccess?.companyId === selectedCompany?.id;
  const [tab, setTab] = useHubQueryState<TabValue>({
    key: "tab",
    // Until access loads, keep a deep-linked tab instead of stripping it.
    allowedValues: accessReady ? visibleValues : TAB_OPTIONS.map((option) => option.value),
    knownValues: TAB_OPTIONS.map((option) => option.value),
    defaultValue,
  });

  if (!accessReady) return <LoadingSkeleton variant="page" className="p-4" />;

  if (visibleOptions.length === 0) {
    return <RestrictedTabsState />;
  }

  const effectiveTab = visibleValues.includes(tab) ? tab : defaultValue;

  return (
    <Tabs value={effectiveTab} onValueChange={(value) => setTab(value as TabValue)}>
      <PeopleHubTabStrip
        tabs={visibleOptions}
        ariaLabel={t("factory-payroll.employeeSections")}
        testIdPrefix="employees"
      />

      <Suspense fallback={<LoadingSkeleton variant="page" />}>
        {visibleValues.map((value) => {
          const Panel = TAB_PANELS[value];
          return (
            <TabsContent key={value} value={value} className="mt-0">
              <Panel />
            </TabsContent>
          );
        })}
      </Suspense>
    </Tabs>
  );
}
