import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/PageHeader";
import { FactoryRelatedLinks } from "@/components/FactoryRelatedLinks";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Users, UserRound } from "lucide-react";
import FactoryCustomers from "@/pages/factory/factorycustomers/FactoryCustomers";
import FactorySuppliers from "@/pages/factory/factory-suppliers/FactorySuppliers";
import { RestrictedTabsState } from "@/components/RestrictedTabsState";
import { useHubQueryState } from "@/hooks/use-hub-query-state";
import type { FactoryMyAccess } from "@shared/apiTypes";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { FactoryHubAccessState, isFactoryHubAccessReady } from "./FactoryHubAccessState";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySetupCatalog } from "@/i18n/catalog/factory-setup";

type Section = "customers" | "suppliers";
const SECTIONS = ["suppliers", "customers"] as const;

export default function FactoryPartiesHub() {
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
      : ["hide_tab_parties_customers", "hide_tab_parties_suppliers"];

  return <FactoryPartiesTabs hidden={hidden} />;
}

function FactoryPartiesTabs({ hidden }: { hidden: readonly string[] }) {
  const { t } = useModuleTranslation(factorySetupCatalog);
  const sections: Section[] = SECTIONS.filter((section) =>
    section === "customers"
      ? !hidden.includes("hide_tab_parties_customers")
      : !hidden.includes("hide_tab_parties_suppliers")
  );
  const defaultSection: Section = sections[0] ?? "suppliers";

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

  const showCustomers = sections.includes("customers");
  const showSuppliers = sections.includes("suppliers");

  return (
    <div className="flex h-full flex-col overflow-hidden bg-background">
      <Tabs
        value={section}
        onValueChange={(value) => setSection(value as Section)}
        className="flex flex-col h-full overflow-hidden"
      >
        <div className="shrink-0 px-4 pt-4 [&>header]:mb-0 [&>header]:border-b-0 [&>header]:pb-0">
          <PageHeader
            title={t("factory-setup.parties")}
            subtitle={t("factory-setup.suppliersAndCustomers")}
            icon={<Users className="h-5 w-5" />}
            showBackButton={false}
          />
          <FactoryRelatedLinks
            className="justify-end pb-2"
            links={[{ href: "/factory/contacts", label: t("factory-setup.contacts") }]}
          />
        </div>
        <TabsList className="border-b px-4 pt-3 shrink-0" aria-label={t("factory-setup.factoryPartiesSections")}>
          {showSuppliers && (
            <TabsTrigger value="suppliers" data-testid="tab-parties-suppliers">
              <UserRound className="h-4 w-4 me-2" />
              {t("factory-setup.suppliers")}
            </TabsTrigger>
          )}
          {showCustomers && (
            <TabsTrigger value="customers" data-testid="tab-parties-customers">
              <Users className="h-4 w-4 me-2" />
              {t("factory-setup.customers")}
            </TabsTrigger>
          )}
        </TabsList>

        {showCustomers && (
          <TabsContent value="customers" className="mt-0 min-h-0 flex-1 overflow-auto p-0">
            <FactoryCustomers />
          </TabsContent>
        )}

        {showSuppliers && (
          <TabsContent value="suppliers" className="mt-0 min-h-0 flex-1 overflow-auto p-4 sm:p-6">
            <FactorySuppliers />
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}
