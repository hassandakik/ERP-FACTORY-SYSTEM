import { PageHeader } from "@/components/PageHeader";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SettingsSectionPanel } from "./SettingsSectionPanel";
import { useSettingsState } from "./useSettingsState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsNavigationCatalog } from "@/i18n/catalog/settings-navigation";

export default function Settings() {
  const { t } = useModuleTranslation(settingsNavigationCatalog);
  const { access, activeSection, activeSectionLabel, visibleSidebarGroups, openSection } = useSettingsState();

  return (
    <div className="flex flex-col sm:h-full">
      <div className="shrink-0 sm:px-6 sm:pt-4">
        <PageHeader
          title={t("settings-navigation.settings")}
          meta={activeSectionLabel ? <span>{activeSectionLabel}</span> : undefined}
        />
      </div>
      <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
        <SettingsNavigation
          activeSection={activeSection}
          openSection={openSection}
          visibleSidebarGroups={visibleSidebarGroups}
        />

        <div className="flex-1 sm:overflow-y-auto py-3 sm:p-6">
          <SettingsSectionPanel section={activeSection} access={access} />
        </div>
      </div>
    </div>
  );
}

function SettingsNavigation({
  activeSection,
  openSection,
  visibleSidebarGroups,
}: Pick<ReturnType<typeof useSettingsState>, "activeSection" | "openSection" | "visibleSidebarGroups">) {
  return (
    <>
      <div className="sm:hidden border-b pb-3 flex items-center gap-2">
        <Select value={activeSection} onValueChange={openSection}>
          <SelectTrigger className="flex-1">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {visibleSidebarGroups.map((group) =>
              group.items.map((item) => (
                <SelectItem key={item.key} value={item.key}>
                  {item.label}
                </SelectItem>
              ))
            )}
          </SelectContent>
        </Select>
      </div>

      <nav className="hidden sm:flex sm:flex-col w-56 shrink-0 border-e bg-muted/30 p-3 gap-3 overflow-y-auto">
        <div className="space-y-4">
          {visibleSidebarGroups.map((group) => (
            <div key={group.label}>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider px-2 mb-1">
                {group.label}
              </p>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.key}
                      onClick={() => openSection(item.key)}
                      className={`flex items-center gap-2 w-full rounded-md px-2 py-1.5 text-sm transition-colors ${activeSection === item.key ? "bg-background font-medium shadow-xs" : "text-muted-foreground hover:bg-muted/50"}`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </nav>
    </>
  );
}
