import { CalendarDays, LayoutPanelLeft, Settings2 } from "lucide-react";
import { SectionSaveBar } from "@/components/SectionSaveBar";
import { Card } from "@/components/ui/card";
import { SectionHeading } from "@/components/ui/section-heading";
import { useSectionSave } from "@/hooks/use-section-save";
import { useUserPreferences, type UserPrefs } from "@/hooks/use-user-preferences";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsPreferencesCatalog } from "@/i18n/catalog/settings-preferences";
import { DateFormatField } from "./DateFormatSettingsCard";
import { WidgetSwitches } from "./FloatingWidgetsSettingsCard";

export function PreferencesTab() {
  const { t } = useModuleTranslation(settingsPreferencesCatalog);
  const { prefs, isLoading, savePrefs } = useUserPreferences();
  const saved = {
    dateFormat: prefs?.dateFormat ?? "MM/DD/YYYY",
    showChatWidget: prefs?.showChatWidget !== false,
    showNotesPanel: prefs?.showNotesPanel !== false,
  };
  const section = useSectionSave({
    saved,
    save: (draft) => {
      const patch: UserPrefs = {};
      if (draft.dateFormat !== saved.dateFormat) patch.dateFormat = draft.dateFormat;
      if (draft.showChatWidget !== saved.showChatWidget) patch.showChatWidget = draft.showChatWidget;
      if (draft.showNotesPanel !== saved.showNotesPanel) patch.showNotesPanel = draft.showNotesPanel;
      return savePrefs(patch);
    },
    successTitle: t("settings-preferences.saved"),
  });
  const disabled = isLoading || section.isSaving;

  return (
    <div className="max-w-3xl space-y-5">
      <SectionHeading>
        <Settings2 />
        {t("settings-preferences.preferences")}
      </SectionHeading>
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-4 p-4 sm:p-6" data-testid="date-format-card">
          <div className="flex-1 basis-56">
            <h3 className="flex items-center gap-2 font-semibold">
              <CalendarDays className="h-4 w-4 text-primary" aria-hidden="true" />
              {t("settings-preferences.dateFormat")}
            </h3>
            <p className="mt-1 text-sm text-muted-foreground">{t("settings-preferences.chooseHowDatesAre")}</p>
          </div>
          <div className="w-full sm:w-48">
            <DateFormatField
              compact
              value={section.draft.dateFormat}
              onChange={(dateFormat) => section.update({ dateFormat })}
              disabled={disabled}
            />
          </div>
        </div>
        <div className="border-t p-4 sm:p-6" data-testid="settings-floating-widgets-card">
          <h3 className="flex items-center gap-2 font-semibold">
            <LayoutPanelLeft className="h-4 w-4 text-primary" aria-hidden="true" />
            {t("settings-preferences.floatingWidgets")}
          </h3>
          <WidgetSwitches draft={section.draft} update={section.update} disabled={disabled} testIdPrefix="settings-" />
        </div>
        <SectionSaveBar
          className="bg-muted/30 px-4 py-3 sm:px-6"
          isDirty={section.isDirty}
          isSaving={section.isSaving}
          disabled={isLoading}
          onSave={() => void section.save()}
          onReset={section.reset}
          data-testid="preferences-save"
        />
      </Card>
    </div>
  );
}
