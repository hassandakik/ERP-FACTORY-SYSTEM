import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { Suspense } from "react";
import { lazyRetry } from "@/lib/lazyRetry";
import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/PageHeader";
import { HardHat, Shield, Users } from "lucide-react";
import FactoryWorkersHub from "@/pages/factory/workers-hub/FactoryWorkersHub";
import { TabsList, PillTabButton } from "@/components/ui/tabs";
import { RestrictedTabsState } from "@/components/RestrictedTabsState";
import { useHubQueryState } from "@/hooks/use-hub-query-state";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { translateFactoryStaffTrackingText } from "@/i18n/factoryStaffTrackingTranslations";
import type { FactoryMyAccess } from "@shared/apiTypes";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { FactoryHubAccessState, isFactoryHubAccessReady } from "../FactoryHubAccessState";
import { API } from "@/lib/api/endpoints";
import { payrollHubSectionImports } from "./payrollHubSectionImports";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog } from "@/i18n/catalog/factory-payroll";

const FactoryEmployeesHub = lazyRetry(payrollHubSectionImports.employees);
const FactoryInsurance = lazyRetry(payrollHubSectionImports.insurance);

type Section = "workers" | "employees" | "insurance";
const SECTIONS: Section[] = ["workers", "employees", "insurance"];
const HIDDEN_KEYS: Record<Section, string> = {
  workers: "hide_tab_payrollhub_workers",
  employees: "hide_tab_payrollhub_employees",
  insurance: "hide_tab_payrollhub_insurance",
};

export default function FactoryPayrollHub() {
  const { selectedCompany } = useCompany();
  const accessQuery = useQuery<FactoryMyAccess>({
    queryKey: companyQueryKey(API.factory.myAccess.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
    staleTime: 5 * 60000,
  });
  const { data: myAccess } = accessQuery;

  if (!isFactoryHubAccessReady(accessQuery, selectedCompany?.id)) {
    return <FactoryHubAccessState query={accessQuery} companyId={selectedCompany?.id} />;
  }

  const hidden =
    myAccess?.companyId === selectedCompany?.id && myAccess?.hasFactoryAccess === true
      ? myAccess.hiddenCostFields
      : Object.values(HIDDEN_KEYS);

  return <FactoryPayrollTabs hidden={hidden} />;
}

function FactoryPayrollTabs({ hidden }: { hidden: readonly string[] }) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  const { language } = useApplicationLanguage();
  const tr = (key: Parameters<typeof translateFactoryStaffTrackingText>[0]) =>
    translateFactoryStaffTrackingText(key, language);
  const sections = SECTIONS.filter((section) => !hidden.includes(HIDDEN_KEYS[section]));
  const defaultSection: Section = sections[0] ?? "workers";

  const [activeSection, setActiveSection] = useHubQueryState<Section>({
    key: "section",
    allowedValues: sections,
    knownValues: SECTIONS,
    defaultValue: defaultSection,
    clearKeys: ["tab", "mode"],
  });

  type TabDef = { key: Section; label: string; Icon: React.ElementType };
  const allTabs: TabDef[] = [
    { key: "workers", label: t("factory-payroll.workers2"), Icon: HardHat },
    { key: "employees", label: t("factory-payroll.employees3"), Icon: Users },
    { key: "insurance", label: t("factory-payroll.insurance"), Icon: Shield },
  ];
  const tabs = allTabs.filter((tab) => sections.includes(tab.key));

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="shrink-0 border-b border-border/70 bg-background">
        {/* Shared PageHeader, laid out like the other Factory hubs (no hand-built gradient banner). */}
        <div className="px-4 pt-4 sm:px-6 [&>header]:mb-0 [&>header]:border-b-0 [&>header]:pb-3">
          <PageHeader
            title={t("factory-payroll.payrollBenefits")}
            subtitle={tr("hubDescription")}
            icon={<Users className="h-5 w-5" />}
            showBackButton={false}
          />
        </div>

        <TabsList className="px-4 pb-3 sm:px-6" aria-label={t("factory-payroll.factorySections")}>
          {tabs.map(({ key, label, Icon }) => {
            const active = activeSection === key;
            return (
              <PillTabButton
                key={key}
                selected={active}
                data-testid={`tab-people-${key}`}
                onClick={() => setActiveSection(key)}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </PillTabButton>
            );
          })}
        </TabsList>
      </div>

      <div className="min-h-0 flex-1 overflow-auto bg-background">
        <Suspense fallback={<LoadingSkeleton variant="page" />}>
          {sections.length === 0 && <RestrictedTabsState />}
          {activeSection === "workers" && sections.includes("workers") && (
            <div className="p-4 sm:p-5">
              <FactoryWorkersHub />
            </div>
          )}
          {activeSection === "employees" && sections.includes("employees") && (
            <div className="p-4 sm:p-6">
              <FactoryEmployeesHub />
            </div>
          )}
          {activeSection === "insurance" && sections.includes("insurance") && <FactoryInsurance />}
        </Suspense>
      </div>
    </div>
  );
}
