import { Suspense } from "react";
import { lazyRetry } from "@/lib/lazyRetry";
import { useQuery } from "@tanstack/react-query";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { PeopleHubTabStrip } from "@/pages/factory/people/PeopleHubTabStrip";
import { HardHat, DollarSign, CalendarDays, Banknote, Gift, BarChart3 } from "lucide-react";
import FactoryWorkers from "@/pages/factory/workers-hub/FactoryWorkers";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { RestrictedTabsState } from "@/components/RestrictedTabsState";
import { useHubQueryState } from "@/hooks/use-hub-query-state";
import type { FactoryMyAccess } from "@shared/apiTypes";
import { FACTORY_WORKERS_HUB_TABS } from "@/pages/factory/config/navigationPresentation";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog, factoryStaffText } from "@/i18n/catalog/factory-staff";

const FactoryPayrollTab = lazyRetry(() => import("@/pages/factory/workers-hub/FactoryPayrollTab"));
const FactoryAttendance = lazyRetry(() => import("@/pages/factory/workers-hub/FactoryAttendance"));
const FactoryAdvancesTab = lazyRetry(() => import("@/pages/factory/workers-hub/FactoryAdvancesTab"));
const FactoryWorkerBonusesTab = lazyRetry(() => import("@/pages/factory/workers-hub/FactoryWorkerBonusesTab"));
const FactoryWorkerAttendanceReport = lazyRetry(
  () => import("@/pages/factory/workers-hub/FactoryWorkerAttendanceReport")
);

type TabValue = "workers" | "payroll" | "attendance" | "report" | "advances" | "bonuses";

const ALL_TAB_OPTIONS: {
  value: TabValue;
  label: string;
  icon: React.ElementType;
  settingKey?: string;
  hiddenKey?: string;
}[] = [
  {
    value: "workers",
    get label() {
      return factoryStaffText("factory-staff.workers");
    },
    icon: HardHat,
    hiddenKey: FACTORY_WORKERS_HUB_TABS.workers,
  },
  {
    value: "payroll",
    get label() {
      return factoryStaffText("factory-staff.payroll");
    },
    icon: DollarSign,
    settingKey: "workersTabPayrollEnabled",
    hiddenKey: FACTORY_WORKERS_HUB_TABS.payroll,
  },
  {
    value: "attendance",
    get label() {
      return factoryStaffText("factory-staff.attendance2");
    },
    icon: CalendarDays,
    settingKey: "workersTabAttendanceEnabled",
    hiddenKey: FACTORY_WORKERS_HUB_TABS.attendance,
  },
  {
    value: "report",
    get label() {
      return factoryStaffText("factory-staff.report");
    },
    icon: BarChart3,
    settingKey: "workersTabReportEnabled",
    hiddenKey: FACTORY_WORKERS_HUB_TABS.report,
  },
  {
    value: "advances",
    get label() {
      return factoryStaffText("factory-staff.advances");
    },
    icon: Banknote,
    settingKey: "workersTabAdvancesEnabled",
    hiddenKey: FACTORY_WORKERS_HUB_TABS.advances,
  },
  {
    value: "bonuses",
    get label() {
      return factoryStaffText("factory-staff.bonuses");
    },
    icon: Gift,
    settingKey: "workersTabBonusesEnabled",
    hiddenKey: FACTORY_WORKERS_HUB_TABS.bonuses,
  },
];

function visibleWorkerTabs(
  myAccess: FactoryMyAccess | undefined,
  companyId: number | undefined,
  settings: Record<string, unknown> | undefined
) {
  const hiddenTabs =
    myAccess?.companyId === companyId && myAccess?.hasFactoryAccess === true
      ? myAccess.hiddenCostFields
      : Object.values(FACTORY_WORKERS_HUB_TABS);

  return ALL_TAB_OPTIONS.filter(({ settingKey, hiddenKey }) => {
    if (hiddenKey && hiddenTabs.includes(hiddenKey)) return false;
    if (settingKey && settings && settings[settingKey] === false) return false;
    return true;
  });
}

export default function FactoryWorkersHub() {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const { selectedCompany } = useCompany();
  const { data: settings, isPending: settingsPending } = useQuery<Record<string, unknown>>({
    queryKey: companyQueryKey(API.factory.settings.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
    staleTime: 60000,
  });

  const { data: myAccess } = useQuery<FactoryMyAccess>({
    queryKey: companyQueryKey(API.factory.myAccess.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
    staleTime: 5 * 60000,
  });
  const visibleOptions = visibleWorkerTabs(myAccess, selectedCompany?.id, settings);
  const visibleValues = visibleOptions.map((option) => option.value);

  const accessReady = myAccess?.companyId === selectedCompany?.id;
  const [tab, setTab] = useHubQueryState<TabValue>({
    key: "tab",
    // Until access loads, keep a deep-linked tab instead of stripping it.
    allowedValues: accessReady ? visibleValues : ALL_TAB_OPTIONS.map((option) => option.value),
    knownValues: ALL_TAB_OPTIONS.map((option) => option.value),
    defaultValue: visibleOptions[0]?.value ?? "workers",
    clearKeys: ["mode"],
  });

  if (!accessReady || (tab !== "workers" && settingsPending)) return <LoadingSkeleton variant="page" className="p-4" />;

  if (visibleOptions.length === 0) {
    return <RestrictedTabsState />;
  }

  return (
    <Tabs value={tab} onValueChange={(value) => setTab(value as TabValue)}>
      <PeopleHubTabStrip tabs={visibleOptions} ariaLabel={t("factory-staff.workerSections")} testIdPrefix="workers" />

      <Suspense fallback={<LoadingSkeleton variant="page" />}>
        {visibleValues.includes("workers") && (
          <TabsContent value="workers" className="mt-0">
            <FactoryWorkers />
          </TabsContent>
        )}
        {visibleValues.includes("payroll") && (
          <TabsContent value="payroll" className="mt-0">
            <FactoryPayrollTab />
          </TabsContent>
        )}
        {visibleValues.includes("attendance") && (
          <TabsContent value="attendance" className="mt-0">
            <FactoryAttendance />
          </TabsContent>
        )}
        {visibleValues.includes("report") && (
          <TabsContent value="report" className="mt-0">
            <FactoryWorkerAttendanceReport />
          </TabsContent>
        )}
        {visibleValues.includes("advances") && (
          <TabsContent value="advances" className="mt-0">
            <FactoryAdvancesTab />
          </TabsContent>
        )}
        {visibleValues.includes("bonuses") && (
          <TabsContent value="bonuses" className="mt-0">
            <FactoryWorkerBonusesTab />
          </TabsContent>
        )}
      </Suspense>
    </Tabs>
  );
}
