import { LayoutPanelLeft } from "lucide-react";
import { FloatingWidgetsSettingsCard } from "../FloatingWidgetsSettingsCard";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsNavigationCatalog } from "@/i18n/catalog/settings-navigation";

export default function FloatingWidgetsSection() {
  const { t } = useModuleTranslation(settingsNavigationCatalog);
  return (
    <div className="space-y-5 max-w-2xl">
      <div>
        <h2 className="text-2xl font-semibold flex items-center gap-2">
          <LayoutPanelLeft className="h-5 w-5" />
          {t("settings-navigation.floatingWidgets")}
        </h2>
        <p className="text-muted-foreground text-sm mt-1">{t("settings-navigation.turnTheFloatingAi")}</p>
      </div>
      <FloatingWidgetsSettingsCard testIdPrefix="settings-" />
    </div>
  );
}
