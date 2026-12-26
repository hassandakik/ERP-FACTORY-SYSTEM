// Extracted from ./FactorySettingsView.tsx
import { OfflinePrepPanel } from "@/components/OfflinePrepPanel";
import { OfflineModePanel } from "@/components/OfflineModePanel";
import { OFFLINE_MODE_ENABLED } from "@/lib/featureFlags";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { WifiOff } from "lucide-react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySetupCatalog } from "@/i18n/catalog/factory-setup";

export function FactorySettingsOfflineModeCard() {
  const { t } = useModuleTranslation(factorySetupCatalog);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <WifiOff className="h-5 w-5 text-muted-foreground" />
          {t("factory-setup.offlineMode")}
        </CardTitle>
        <CardDescription>{t("factory-setup.prepareSupportedFactoryData")}</CardDescription>
      </CardHeader>
      <CardContent>
        <OfflinePrepPanel />
        {OFFLINE_MODE_ENABLED && <OfflineModePanel />}
      </CardContent>
    </Card>
  );
}
