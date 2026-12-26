import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Banknote, RotateCcw, Scissors } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

import { AdvancesView } from "../factoryadvancestab/components/AdvancesView";
import { RepaymentsView } from "../factoryadvancestab/components/RepaymentsView";
import { DeductionsView } from "../factoryadvancestab/components/DeductionsView";
import type { FactoryMyAccess } from "@shared/apiTypes";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";
function useAdvancesTabSettings(companyId: number | undefined) {
  return useQuery({
    queryKey: companyQueryKey(API.factory.settings.path, companyId),
    queryFn: async () => {
      const r = await fetch(API.factory.settings.path);
      return r.ok ? r.json() : {};
    },
    staleTime: 60000,
    enabled: Boolean(companyId),
  });
}

export default function FactoryAdvancesTab() {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const { selectedCompany } = useCompany();
  const [subTab, setSubTab] = useState<"advances" | "repayments" | "deductions">("advances");

  const { data: settings } = useAdvancesTabSettings(selectedCompany?.id);

  const { data: myAccess } = useQuery<FactoryMyAccess>({
    queryKey: companyQueryKey(API.factory.myAccess.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
    staleTime: 5 * 60000,
  });
  const hiddenTabs =
    myAccess?.companyId === selectedCompany?.id && myAccess?.hasFactoryAccess === true
      ? myAccess.hiddenCostFields
      : ["hide_tab_advances_advances", "hide_tab_advances_repayments", "hide_tab_advances_deductions"];

  const showAdvances = !hiddenTabs.includes("hide_tab_advances_advances");
  const showRepayments =
    settings?.advancesTabRepaymentsEnabled !== false && !hiddenTabs.includes("hide_tab_advances_repayments");
  const showDeductions = !hiddenTabs.includes("hide_tab_advances_deductions");
  const visibleTabs = [
    showAdvances ? "advances" : null,
    showRepayments ? "repayments" : null,
    showDeductions ? "deductions" : null,
  ].filter((value): value is "advances" | "repayments" | "deductions" => value !== null);
  const activeTab = visibleTabs.includes(subTab) ? subTab : visibleTabs[0];

  useEffect(() => {
    if (activeTab && subTab !== activeTab) setSubTab(activeTab);
  }, [activeTab, subTab]);

  if (!activeTab) {
    return <div className="p-4 text-sm text-muted-foreground">{t("factory-staff.noAdvancesTabsAre")}</div>;
  }

  return (
    <Tabs value={activeTab} onValueChange={(value) => setSubTab(value as "advances" | "repayments" | "deductions")}>
      <TabsList className="mb-4" aria-label={t("factory-staff.factoryAdvancesAndDeductions")}>
        {showAdvances && (
          <TabsTrigger value="advances" data-testid="subtab-advances">
            <Banknote className="h-4 w-4 me-2" />
            {t("factory-staff.advances")}
          </TabsTrigger>
        )}
        {showRepayments && (
          <TabsTrigger value="repayments" data-testid="subtab-repayments">
            <RotateCcw className="h-4 w-4 me-2" />
            {t("factory-staff.repayments")}
          </TabsTrigger>
        )}
        {showDeductions && (
          <TabsTrigger value="deductions" data-testid="subtab-deductions">
            <Scissors className="h-4 w-4 me-2" />
            {t("factory-staff.deductions")}
          </TabsTrigger>
        )}
      </TabsList>

      {showAdvances && (
        <TabsContent value="advances" className="mt-0">
          <AdvancesView />
        </TabsContent>
      )}
      {showRepayments && (
        <TabsContent value="repayments" className="mt-0">
          <RepaymentsView />
        </TabsContent>
      )}
      {showDeductions && (
        <TabsContent value="deductions" className="mt-0">
          <DeductionsView />
        </TabsContent>
      )}
    </Tabs>
  );
}
