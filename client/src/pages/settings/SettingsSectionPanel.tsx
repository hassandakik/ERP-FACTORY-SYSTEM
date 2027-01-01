import { Suspense, type ComponentType } from "react";
import { LoadingState } from "@/components/ui/page-state";
import { lazyRetry } from "@/lib/lazyRetry";
import { settingsSectionImports, type SettingsSectionKey } from "./settingsSectionImports";
import { canOpenFactoryAttendanceSettings, type SettingsAccess } from "./useSettingsAccess";

const SECTIONS: Record<SettingsSectionKey, ComponentType> = {
  "users-permissions": lazyRetry(settingsSectionImports["users-permissions"]),
  "sessions-hub": lazyRetry(settingsSectionImports["sessions-hub"]),
  "ai-assistant": lazyRetry(settingsSectionImports["ai-assistant"]),
  companies: lazyRetry(settingsSectionImports.companies),
  "appearance-seasonal": lazyRetry(settingsSectionImports["appearance-seasonal"]),
  preferences: lazyRetry(settingsSectionImports.preferences),
  "supplier-tracking-defaults": lazyRetry(settingsSectionImports["supplier-tracking-defaults"]),
  "scheduled-whatsapp-messages": lazyRetry(settingsSectionImports["scheduled-whatsapp-messages"]),
  "recurring-journals": lazyRetry(settingsSectionImports["recurring-journals"]),
  "data-tools": lazyRetry(settingsSectionImports["data-tools"]),
  "edit-log": lazyRetry(settingsSectionImports["edit-log"]),
  "files-export": lazyRetry(settingsSectionImports["files-export"]),
  "export-center": lazyRetry(settingsSectionImports["export-center"]),
  "excel-appearance": lazyRetry(settingsSectionImports["excel-appearance"]),
  "pos-setup": lazyRetry(settingsSectionImports["pos-setup"]),
  "automatic-priority-printing": lazyRetry(settingsSectionImports["automatic-priority-printing"]),
  "attendance-devices": lazyRetry(settingsSectionImports["attendance-devices"]),
  "fx-rates": lazyRetry(settingsSectionImports["fx-rates"]),
  "company-timezone": lazyRetry(settingsSectionImports["company-timezone"]),
  system: lazyRetry(settingsSectionImports.system),
};

/**
 * Sections that stay closed without the named access, even when the address names
 * them while the signed-in user is still loading. The rest are open to every user
 * who reaches Settings.
 */
const REQUIRES: Partial<Record<SettingsSectionKey, (access: SettingsAccess) => boolean>> = {
  "appearance-seasonal": (access) => access.isDeveloperMode,
  "data-tools": (access) => access.isDeveloperMode,
  "excel-appearance": (access) => access.isDeveloperMode,
  "supplier-tracking-defaults": (access) => access.isDeveloperMode && access.showSupplierTrackingDefaults,
  "sessions-hub": (access) => access.canAccessSystemTools,
  "ai-assistant": (access) => access.canAccessSystemTools,
  "recurring-journals": (access) => access.canAccessSystemTools,
  "scheduled-whatsapp-messages": (access) => access.canAccessSystemTools,
  system: (access) => access.canAccessSystemTools,
  "pos-setup": (access) => access.canAccessSystemTools && access.appMode !== "factory",
  "fx-rates": (access) => access.appMode === "factory",
  "automatic-priority-printing": (access) => access.canAccessAdminSections && access.appMode === "factory",
  "attendance-devices": canOpenFactoryAttendanceSettings,
  "company-timezone": (access) =>
    access.canAccessAdminSections && access.appMode === "factory" && access.canManageCompanyTimezone,
};

function isSettingsSection(key: string): key is SettingsSectionKey {
  return Object.hasOwn(SECTIONS, key);
}

/** The open settings section. Its code and its state exist only while it is open. */
export function SettingsSectionPanel({ section, access }: { section: string; access: SettingsAccess }) {
  if (!isSettingsSection(section) || REQUIRES[section]?.(access) === false) return null;
  const Section = SECTIONS[section];
  return (
    <Suspense fallback={<LoadingState />}>
      <Section />
    </Suspense>
  );
}
