import { HubSectionHeadings } from "@/components/pageHeaderLevel";
import { useQuery } from "@tanstack/react-query";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ClipboardCheck, FileText, Award } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import FactorySupplierReport from "@/pages/factory/FactorySupplierReport";
import FactorySupplierStatement from "@/pages/factory/supplier-statement/FactorySupplierStatement";
import FactorySupplierScoreboard from "@/pages/factory/supplier-hub/FactorySupplierScoreboard";
import { RestrictedTabsState } from "@/components/RestrictedTabsState";
import { useHubQueryState } from "@/hooks/use-hub-query-state";
import type { FactoryMyAccess } from "@shared/apiTypes";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { FactoryHubAccessState, isFactoryHubAccessReady } from "../FactoryHubAccessState";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySuppliersCatalog } from "@/i18n/catalog/factory-suppliers";

type Section = "report" | "statement" | "scores";
const SECTIONS = ["report", "statement", "scores"] as const;
const HIDDEN_KEYS: Record<Section, string> = {
  report: "hide_tab_supplier_intel_report",
  statement: "hide_tab_supplier_intel_statement",
  scores: "hide_tab_supplier_intel_scores",
};

export default function FactorySupplierHub() {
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

  return <FactorySupplierTabs hidden={hidden} />;
}

function FactorySupplierTabs({ hidden }: { hidden: readonly string[] }) {
  const { t } = useModuleTranslation(factorySuppliersCatalog);
  const sections: Section[] = SECTIONS.filter((section) => !hidden.includes(HIDDEN_KEYS[section]));
  const defaultSection: Section = sections[0] ?? "report";

  const [section, setSection] = useHubQueryState<Section>({
    key: "section",
    allowedValues: sections,
    knownValues: SECTIONS,
    defaultValue: defaultSection,
    clearKeys: ["tab"],
  });

  if (sections.length === 0) {
    return <RestrictedTabsState />;
  }

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <Tabs
        value={section}
        onValueChange={(value) => setSection(value as Section)}
        className="flex flex-col h-full overflow-hidden"
      >
        {/* Hub title: the sidebar label of /factory/intelligence/supplier-hub. */}
        <div className="shrink-0 px-4 pt-4 [&>header]:mb-0 [&>header]:border-b-0 [&>header]:pb-0">
          <PageHeader
            title={t("factory-suppliers.supplierIntel")}
            icon={<ClipboardCheck className="h-5 w-5" />}
            showBackButton={false}
          />
        </div>
        <TabsList className="border-b px-4 pt-3 shrink-0" aria-label={t("factory-suppliers.factorySupplierSections")}>
          {sections.includes("report") && (
            <TabsTrigger value="report" data-testid="tab-supplier-hub-report">
              <FileText className="h-4 w-4 me-2" />
              {t("factory-suppliers.supplierReport")}
            </TabsTrigger>
          )}
          {sections.includes("statement") && (
            <TabsTrigger value="statement" data-testid="tab-supplier-hub-statement">
              <ClipboardCheck className="h-4 w-4 me-2" />
              {t("factory-suppliers.supplierStatement")}
            </TabsTrigger>
          )}
          {sections.includes("scores") && (
            <TabsTrigger value="scores" data-testid="tab-supplier-hub-scores">
              <Award className="h-4 w-4 me-2" />
              {t("factory-suppliers.supplierScores")}
            </TabsTrigger>
          )}
        </TabsList>
        <HubSectionHeadings>
          {sections.includes("report") && (
            <TabsContent value="report" className="flex-1 overflow-auto mt-0 p-4">
              <FactorySupplierReport />
            </TabsContent>
          )}
          {sections.includes("statement") && (
            <TabsContent value="statement" className="flex-1 overflow-auto mt-0 p-4">
              <FactorySupplierStatement />
            </TabsContent>
          )}
          {sections.includes("scores") && (
            <TabsContent value="scores" className="flex-1 overflow-auto mt-0 p-4">
              <FactorySupplierScoreboard />
            </TabsContent>
          )}
        </HubSectionHeadings>
      </Tabs>
    </div>
  );
}
