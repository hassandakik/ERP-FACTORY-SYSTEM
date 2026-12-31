/** Page code of each settings section, by the value it has in ?section=. */
export const settingsSectionImports = {
  "users-permissions": () => import("./sections/UsersPermissionsSection"),
  "sessions-hub": () => import("./sections/SessionsSection"),
  "ai-assistant": () => import("./aiassistant/AiAssistantSection"),
  companies: () => import("./CompaniesTab").then((m) => ({ default: m.CompaniesTab })),
  "appearance-seasonal": () =>
    import("./ChristmasModeSettingsCard").then((m) => ({ default: m.ChristmasModeSettingsCard })),
  preferences: () => import("./PreferencesTab").then((m) => ({ default: m.PreferencesTab })),
  "supplier-tracking-defaults": () => import("./sections/SupplierTrackingDefaultsSection"),
  "scheduled-whatsapp-messages": () =>
    import("./ScheduledWhatsAppMessagesTab").then((m) => ({ default: m.ScheduledWhatsAppMessagesTab })),
  "recurring-journals": () => import("./RecurringJournalsTab").then((m) => ({ default: m.RecurringJournalsTab })),
  "data-tools": () => import("./DataToolsTab").then((m) => ({ default: m.DataToolsTab })),
  "edit-log": () => import("./sections/EditLogSection"),
  "files-export": () => import("./FileStorageAndExport").then((m) => ({ default: m.FileStorageAndExport })),
  "export-center": () => import("./ExportCenter").then((m) => ({ default: m.ExportCenter })),
  "excel-appearance": () => import("./sections/ExcelAppearanceSection"),
  "pos-setup": () => import("./sections/PosSetupSection"),
  "automatic-priority-printing": () => import("./sections/AutomaticPriorityPrintingSection"),
  "attendance-devices": () => import("./sections/AttendanceDevicesSection"),
  "fx-rates": () => import("./sections/FxRatesSection"),
  "company-timezone": () => import("./sections/CompanyTimezoneSection"),
  system: () => import("./sections/SystemToolsSection"),
};

export type SettingsSectionKey = keyof typeof settingsSectionImports;
