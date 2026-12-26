import { useSaveAction } from "@/hooks/use-save-action";
import { Card } from "@/components/ui/card";

import { Switch } from "@/components/ui/switch";

import { useQuery } from "@tanstack/react-query";
import { useAppMode } from "@/contexts/AppModeContext";
import { getApiRequest } from "@/lib/factoryApi";
import { Upload, ShoppingCart } from "lucide-react";
import { CompanyTimezoneCard } from "./CompanyTimezoneCard";
import { PosTransferApprovalSettingsCard } from "./PosTransferApprovalSettingsCard";
import { useCompany } from "@/contexts/CompanyContext";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsPreferencesCatalog } from "@/i18n/catalog/settings-preferences";

export function PosSettingsTab() {
  const { t, tNode } = useModuleTranslation(settingsPreferencesCatalog);
  const { selectedCompany } = useCompany();
  const appMode = useAppMode();
  const modeApiRequest = getApiRequest(appMode);

  const { data: companySettings } = useQuery({
    queryKey: ["/api/company-settings", selectedCompany?.id],
    enabled: !!selectedCompany?.id,
    queryFn: async () => {
      const res = await fetch(`/api/company-settings?companyId=${selectedCompany?.id}`, { credentials: "include" });
      if (!res.ok) return null;
      return res.json();
    },
  });

  const toggleMutation = useSaveAction({
    mutationFn: async (enabled: boolean) => {
      const res = await modeApiRequest("POST", "/api/company-settings", {
        companyId: selectedCompany?.id,
        posExcelImportEnabled: enabled,
      });
      return res.json();
    },
    invalidate: [["/api/company-settings"], ["/api/company-settings", selectedCompany?.id]],
    success: { title: t("settings-preferences.updated"), description: t("settings-preferences.posExcelImportSetting") },
    errorTitle: t("settings-preferences.updateFailed"),
  });

  if (!selectedCompany) {
    return (
      <Card className="p-6">
        <p className="text-muted-foreground">{t("settings-preferences.selectACompanyTo")}</p>
      </Card>
    );
  }

  const isEnabled = companySettings?.posExcelImportEnabled ?? false;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <ShoppingCart className="h-5 w-5" />
        <h2 className="text-lg font-semibold" data-testid="text-pos-settings-title">
          {t("settings-preferences.posSettings")}
        </h2>
      </div>
      <p className="text-sm text-muted-foreground">
        {tNode("settings-preferences.configureFeaturesAvailableTo", { name: selectedCompany.name })}
      </p>

      <CompanyTimezoneCard />

      <Card className="p-6">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-4">
            <div className="p-3 bg-success-soft rounded-lg">
              <Upload className="h-6 w-6 text-success-soft-foreground" />
            </div>
            <div>
              <h3 className="font-semibold" data-testid="text-pos-excel-import-title">
                {t("settings-preferences.posExcelImport")}
              </h3>
              <p className="text-sm text-muted-foreground">{t("settings-preferences.allowPosUsersTo")}</p>
            </div>
          </div>
          <Switch
            checked={isEnabled}
            onCheckedChange={(checked) => toggleMutation.mutate(checked)}
            disabled={toggleMutation.isPending}
            data-testid="switch-pos-excel-import"
          />
        </div>
      </Card>
      <PosTransferApprovalSettingsCard />
    </div>
  );
}
