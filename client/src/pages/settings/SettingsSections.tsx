import { CompanyTimezoneCard } from "./CompanyTimezoneCard";
import type { useSettingsState } from "./useSettingsState";
import { LayoutPanelLeft } from "lucide-react";
import { FxRatesCard } from "./FxRatesCard";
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

export function CompanyAppearanceSettings({ state }: { state: ReturnType<typeof useSettingsState> }) {
  const { showSupplierTrackingDefaults, isDeveloperMode, activeSection } = state;
  return (
    <>
      {activeSection === "supplier-tracking-defaults" && isDeveloperMode && showSupplierTrackingDefaults && (
        <SupplierTrackingDefaultsTab canManage={true} />
      )}
      {activeSection === "data-tools" && isDeveloperMode && <DataToolsTab />}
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
    </>
  );
}

export function AccessAndScheduleSettings({ state }: { state: ReturnType<typeof useSettingsState> }) {
  const { appMode, effectiveRole, isDeveloperMode, canAccessSystemTools, activeSection } = state;
  return (
    <>
      {activeSection === "users-permissions" && <UsersPermissionsHub userRole={effectiveRole} appMode={appMode} />}
      {activeSection === "sessions-hub" && canAccessSystemTools && (
        <SessionsHub isAdmin={true} isDev={isDeveloperMode} />
      )}
      {activeSection === "recurring-journals" && canAccessSystemTools && <RecurringJournalsTab />}
      {activeSection === "scheduled-whatsapp-messages" && canAccessSystemTools && <ScheduledWhatsAppMessagesTab />}
    </>
  );
}

export function OperationalSettings({ state }: { state: ReturnType<typeof useSettingsState> }) {
  const {
    selectedCompany,
    appMode,
    canManageCompanyTimezone,
    effectiveRole,
    canAccessSystemTools,
    canAccessAdminSections,
    activeSection,
  } = state;
  return (
    <>
      {activeSection === "edit-log" && <EditLogTab selectedCompany={selectedCompany} />}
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
    </>
  );
}

export function ExportAndSystemSettings({ state }: { state: ReturnType<typeof useSettingsState> }) {
  const { selectedCompany, appMode, companies, effectiveRole, isDeveloperMode, canAccessSystemTools, activeSection } =
    state;
  return (
    <>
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
