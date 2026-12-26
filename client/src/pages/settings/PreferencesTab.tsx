import { Settings2 } from "lucide-react";
import { DateFormatSettingsCard } from "./DateFormatSettingsCard";
import { SectionHeading } from "@/components/ui/section-heading";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsPreferencesCatalog } from "@/i18n/catalog/settings-preferences";

export function PreferencesTab() {
  const { t } = useModuleTranslation(settingsPreferencesCatalog);
  return (
    <div className="space-y-6 max-w-lg">
      <div>
        <SectionHeading>
          <Settings2 className="h-5 w-5" />
          {t("settings-preferences.preferences")}
        </SectionHeading>
        <p className="text-muted-foreground text-sm mt-1">{t("settings-preferences.customizeYourDisplayAnd")}</p>
      </div>
      <DateFormatSettingsCard />
    </div>
  );
}
