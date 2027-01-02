import { QuietPageHeader } from "@/components/QuietPageHeader";
import { SURFACE_CLASS } from "@/components/pageLook";
import { cn } from "@/lib/utils";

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
        <QuietPageHeader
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

      <nav className={cn(SURFACE_CLASS, "my-4 ms-6 hidden w-60 shrink-0 flex-col overflow-y-auto py-3 sm:flex")}>
        <div className="space-y-4">
          {visibleSidebarGroups.map((group) => (
            <div key={group.label}>
              <p className="mb-1 px-4 text-xs font-semibold text-primary">{group.label}</p>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.key}
                      onClick={() => openSection(item.key)}
                      aria-current={activeSection === item.key ? "page" : undefined}
                      className={cn(
                        "flex w-full items-center gap-2 border-s-4 px-3 py-2 text-start text-sm transition-colors",
                        activeSection === item.key
                          ? "border-s-primary bg-primary/10 font-semibold"
                          : "border-s-transparent hover:bg-muted/50"
                      )}
                    >
                      <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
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
