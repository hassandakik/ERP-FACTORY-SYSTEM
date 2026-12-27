import { HubSectionHeadings } from "@/components/pageHeaderLevel";
import { useQuery } from "@tanstack/react-query";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BarChart3, Trash2, Beaker, Ship } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import ProductionSummary from "@/pages/factory/production-summary/ProductionSummary";
import FactoryWaste from "@/pages/factory/waste/FactoryWaste";
import FactoryMixOptimizer from "@/pages/factory/production-intel-hub/FactoryMixOptimizer";
import FactoryContainerTracking from "@/pages/factory/production-intel-hub/FactoryContainerTracking";
import { RestrictedTabsState } from "@/components/RestrictedTabsState";
import { useHubQueryState } from "@/hooks/use-hub-query-state";
import type { FactoryMyAccess } from "@shared/apiTypes";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { FactoryHubAccessState, isFactoryHubAccessReady } from "../FactoryHubAccessState";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

type Section = "production-summary" | "waste" | "mix-optimizer" | "container-tracking";
const SECTIONS = ["production-summary", "waste", "mix-optimizer", "container-tracking"] as const;
const HIDDEN_KEYS: Record<Section, string> = {
  "production-summary": "hide_tab_production_intel_summary",
  waste: "hide_tab_production_intel_waste",
  "mix-optimizer": "hide_tab_production_intel_mix",
  "container-tracking": "hide_tab_production_intel_container_tracking",
};

export default function FactoryProductionIntelHub() {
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

  return <FactoryProductionIntelTabs hidden={hidden} />;
}

function FactoryProductionIntelTabs({ hidden }: { hidden: readonly string[] }) {
  const sections: Section[] = SECTIONS.filter((section) => !hidden.includes(HIDDEN_KEYS[section]));
  const defaultSection: Section = sections[0] ?? "production-summary";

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
      <ProductionIntelSection section={section} setSection={setSection} sections={sections} />
    </div>
  );
}

function ProductionIntelSection({
  section,
  setSection,
  sections,
}: {
  section: Section;
  setSection: (nextValue: Section) => void;
  sections: Section[];
}) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <Tabs
      value={section}
      onValueChange={(value) => setSection(value as Section)}
      className="flex flex-col h-full overflow-hidden"
    >
      {/* Hub title: the sidebar label of /factory/intelligence/production-hub. */}
      <div className="shrink-0 px-4 pt-4 [&>header]:mb-0 [&>header]:border-b-0 [&>header]:pb-0">
        <PageHeader
          title={t("factory-production.productionIntel")}
          icon={<Beaker className="h-5 w-5" />}
          showBackButton={false}
        />
      </div>
      <TabsList
        className="border-b px-4 pt-3 shrink-0"
        aria-label={t("factory-production.productionIntelligenceSections")}
      >
        {sections.includes("production-summary") && (
          <TabsTrigger value="production-summary" data-testid="tab-production-intel-summary">
            <BarChart3 className="h-4 w-4 me-2" />
            {t("factory-production.productionSummary")}
          </TabsTrigger>
        )}
        {sections.includes("waste") && (
          <TabsTrigger value="waste" data-testid="tab-production-intel-waste">
            <Trash2 className="h-4 w-4 me-2" />
            {t("factory-production.wasteTracking")}
          </TabsTrigger>
        )}
        {sections.includes("mix-optimizer") && (
          <TabsTrigger value="mix-optimizer" data-testid="tab-production-intel-mix">
            <Beaker className="h-4 w-4 me-2" />
            {t("factory-production.mixOptimizer")}
          </TabsTrigger>
        )}
        {sections.includes("container-tracking") && (
          <TabsTrigger value="container-tracking" data-testid="tab-production-intel-container-tracking">
            <Ship className="h-4 w-4 me-2" />
            {t("factory-production.containerTracking")}
          </TabsTrigger>
        )}
      </TabsList>
      <ProductionIntelContent sections={sections} />
    </Tabs>
  );
}

function ProductionIntelContent({ sections }: { sections: Section[] }) {
  return (
    <HubSectionHeadings>
      {sections.includes("production-summary") && (
        <TabsContent value="production-summary" className="flex-1 overflow-auto mt-0 p-4">
          <ProductionSummary />
        </TabsContent>
      )}
      {sections.includes("waste") && (
        <TabsContent value="waste" className="flex-1 overflow-auto mt-0 p-4">
          <FactoryWaste />
        </TabsContent>
      )}
      {sections.includes("mix-optimizer") && (
        <TabsContent value="mix-optimizer" className="flex-1 overflow-auto mt-0 p-4">
          <FactoryMixOptimizer />
        </TabsContent>
      )}
      {sections.includes("container-tracking") && (
        <TabsContent value="container-tracking" className="flex-1 overflow-auto mt-0 p-4">
          <FactoryContainerTracking />
        </TabsContent>
      )}
    </HubSectionHeadings>
  );
}
