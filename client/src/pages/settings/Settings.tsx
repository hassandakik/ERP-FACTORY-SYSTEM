import { PageHeader } from "@/components/PageHeader";
import { LayoutPanelLeft } from "lucide-react";

import { FxRatesCard } from "./FxRatesCard";
import { CompanyTimezoneCard } from "./CompanyTimezoneCard";
import { CompaniesTab } from "./CompaniesTab";
import { SystemToolsTab } from "./SystemToolsTab";
import { PreferencesTab } from "./PreferencesTab";
import { ChristmasModeSettingsCard } from "./ChristmasModeSettingsCard";
import { EditLogTab } from "./EditLogTab";
import { SessionsHub } from "./SessionsHub";
import { DataToolsTab } from "./DataToolsTab";
import { PosSetupHub } from "./PosSetupHub";
import { FileStorageAndExport } from "./FileStorageAndExport";
import { ExportCenter } from "./ExportCenter";
import { ExcelAppearanceSettingsTab } from "./ExcelAppearanceSettingsTab";
import { UsersPermissionsHub } from "./UsersPermissionsHub";
import { SupplierTrackingDefaultsTab } from "./SupplierTrackingDefaultsTab";
import { RecurringJournalsTab } from "./RecurringJournalsTab";
import { ScheduledWhatsAppMessagesTab } from "./ScheduledWhatsAppMessagesTab";
import { AutomaticPriorityPrintingCard } from "../factory/factorysettings/AutomaticPriorityPrintingCard";
import { FloatingWidgetsSettingsCard } from "./FloatingWidgetsSettingsCard";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useSettingsState } from "./useSettingsState";

export default function Settings() {
  const {
    selectedCompany,
    appMode,
    companies,
    showSupplierTrackingDefaults,
    canManageCompanyTimezone,
    effectiveRole,
    isDeveloperMode,
    canAccessSystemTools,
    canAccessAdminSections,
    visibleSidebarGroups,
    activeSection,
    openSection,
    activeSectionLabel,
  } = useSettingsState();

  return (
    <div className="flex flex-col sm:h-full">
      <div className="shrink-0 sm:px-6 sm:pt-4">
        <PageHeader title="Settings" meta={activeSectionLabel ? <span>{activeSectionLabel}</span> : undefined} />
      </div>
      <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
        <SettingsNavigation
          activeSection={activeSection}
          openSection={openSection}
          visibleSidebarGroups={visibleSidebarGroups}
        />

        <div className="flex-1 sm:overflow-y-auto py-3 sm:p-6">
          {activeSection === "companies" && <CompaniesTab />}
          {activeSection === "appearance-seasonal" && isDeveloperMode && <ChristmasModeSettingsCard />}
          {activeSection === "floating-widgets" && (
            <div className="space-y-5 max-w-2xl">
              <div>
                <h2 className="text-2xl font-semibold flex items-center gap-2">
                  <LayoutPanelLeft className="h-5 w-5" />
                  Floating Widgets
                </h2>
                <p className="text-muted-foreground text-sm mt-1">
                  Turn the floating AI assistant and My Notes buttons on or off.
                </p>
              </div>
              <FloatingWidgetsSettingsCard testIdPrefix="settings-" />
            </div>
          )}
          {activeSection === "users-permissions" && <UsersPermissionsHub userRole={effectiveRole} appMode={appMode} />}
          {activeSection === "sessions-hub" && canAccessSystemTools && (
            <SessionsHub isAdmin={true} isDev={isDeveloperMode} />
          )}
          {activeSection === "supplier-tracking-defaults" && isDeveloperMode && showSupplierTrackingDefaults && (
            <SupplierTrackingDefaultsTab canManage={true} />
          )}
          {activeSection === "recurring-journals" && canAccessSystemTools && <RecurringJournalsTab />}
          {activeSection === "scheduled-whatsapp-messages" && canAccessSystemTools && <ScheduledWhatsAppMessagesTab />}
          {activeSection === "edit-log" && <EditLogTab selectedCompany={selectedCompany} />}
          {activeSection === "data-tools" && isDeveloperMode && <DataToolsTab />}
          {activeSection === "pos-setup" && canAccessSystemTools && appMode !== "factory" && (
            <PosSetupHub userRole={effectiveRole} />
          )}
          {activeSection === "automatic-priority-printing" && canAccessAdminSections && appMode === "factory" && (
            <div className="space-y-5 max-w-3xl">
              <AutomaticPriorityPrintingCard />
            </div>
          )}
          {activeSection === "fx-rates" && appMode === "factory" && (
            <div className="space-y-5 max-w-2xl">
              <FxRatesCard />
            </div>
          )}
          <CompanyTimezoneSection
            activeSection={activeSection}
            canAccessAdminSections={canAccessAdminSections}
            appMode={appMode}
            canManageCompanyTimezone={canManageCompanyTimezone}
          />
          {activeSection === "files-export" && <FileStorageAndExport />}
          {activeSection === "export-center" && <ExportCenter />}
          {activeSection === "excel-appearance" && isDeveloperMode && (
            <ExcelAppearanceSettingsTab company={selectedCompany} />
          )}
          {activeSection === "preferences" && <PreferencesTab />}
          {activeSection === "system" && canAccessSystemTools && (
            <SystemToolsTab
              appMode={appMode}
              currentUser={{ role: effectiveRole }}
              selectedCompany={selectedCompany}
              companies={companies}
            />
          )}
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

function CompanyTimezoneSection({
  activeSection,
  canAccessAdminSections,
  appMode,
  canManageCompanyTimezone,
}: Pick<
  ReturnType<typeof useSettingsState>,
  "activeSection" | "canAccessAdminSections" | "appMode" | "canManageCompanyTimezone"
>) {
  if (
    activeSection !== "company-timezone" ||
    !canAccessAdminSections ||
    appMode !== "factory" ||
    !canManageCompanyTimezone
  )
    return null;
  return (
    <div className="space-y-5 max-w-2xl">
      <CompanyTimezoneCard />
    </div>
  );
}
