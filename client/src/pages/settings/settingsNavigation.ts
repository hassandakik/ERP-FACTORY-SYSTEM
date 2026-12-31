import {
  Building2,
  Users,
  Settings2,
  Shield,
  Database,
  History,
  Upload,
  Zap,
  ShoppingCart,
  TrendingUp,
  Wrench,
  MapPin,
  CalendarClock,
  MessageSquareText,
  Printer,
  Images,
  Clock,
  ScanFace,
  Snowflake,
  FileSpreadsheet,
  Gauge,
  Bot,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { INTELLIGENCE_SETTINGS_ROUTE } from "@shared/factoryIntelligence/features";
import { canOpenFactoryAttendanceSettings, type SettingsAccess } from "./useSettingsAccess";
import { settingsNavigationText } from "@/i18n/catalog/settings-navigation";

interface SettingsSidebarItem {
  key: string;
  label: string;
  icon: LucideIcon;
  devOnly?: boolean;
  adminOnly?: boolean;
  systemAdminOnly?: boolean;
  href?: string;
}

const factoryItems = (canManageCompanyTimezone: boolean): SettingsSidebarItem[] => [
  {
    key: "automatic-priority-printing",
    label: settingsNavigationText("settings-navigation.automaticPriorityPrinting"),
    icon: Printer,
    adminOnly: true,
  },
  {
    key: "attendance-devices",
    label: settingsNavigationText("settings-navigation.attendanceDevices"),
    icon: ScanFace,
    adminOnly: true,
  },
  {
    key: "label-banner-images",
    label: settingsNavigationText("settings-navigation.labelBannerImages"),
    icon: Images,
    href: "/factory/label-banners",
    adminOnly: true,
  },
  {
    key: "factory-intelligence",
    label: settingsNavigationText("settings-navigation.factoryIntelligence"),
    icon: Gauge,
    href: INTELLIGENCE_SETTINGS_ROUTE,
    adminOnly: true,
  },
  { key: "fx-rates", label: settingsNavigationText("settings-navigation.fxRates"), icon: TrendingUp },
  ...(canManageCompanyTimezone
    ? [
        {
          key: "company-timezone",
          label: settingsNavigationText("settings-navigation.companyTimezone"),
          icon: Clock,
          adminOnly: true,
        },
      ]
    : []),
];

interface SettingsSidebarGroup {
  label: string;
  items: SettingsSidebarItem[];
}

const toolsItems = (excelAppearanceLabel: string): SettingsSidebarItem[] => [
  {
    key: "data-tools",
    label: settingsNavigationText("settings-navigation.dataTools"),
    icon: Database,
    devOnly: true,
  },
  { key: "edit-log", label: settingsNavigationText("settings-navigation.editLog"), icon: History },
  { key: "files-export", label: settingsNavigationText("settings-navigation.filesExport"), icon: Upload },
  { key: "export-center", label: settingsNavigationText("settings-navigation.exportCenter"), icon: Zap },
  { key: "excel-appearance", label: excelAppearanceLabel, icon: FileSpreadsheet, devOnly: true },
];

/** Point of sale; not in the factory app. */
const posItems = (appMode: SettingsAccess["appMode"]) =>
  appMode !== "factory"
    ? [
        {
          key: "pos-setup",
          label: settingsNavigationText("settings-navigation.posSetup"),
          icon: ShoppingCart,
          systemAdminOnly: true,
        },
      ]
    : [];

/** Users, rights and sessions. */
const userItems = () => [
  {
    key: "users-permissions",
    label: settingsNavigationText("settings-navigation.usersPermissions"),
    icon: Users,
  },
  {
    key: "sessions-hub",
    label: settingsNavigationText("settings-navigation.sessionsUsers"),
    icon: Shield,
    systemAdminOnly: true,
  },
  {
    key: "ai-assistant",
    label: settingsNavigationText("settings-navigation.aiAssistant"),
    icon: Bot,
    systemAdminOnly: true,
  },
];

/** Company, appearance and preferences. */
const generalItems = () => [
  { key: "companies", label: settingsNavigationText("settings-navigation.companies"), icon: Building2 },
  {
    key: "appearance-seasonal",
    label: settingsNavigationText("settings-navigation.appearanceSeasonal"),
    icon: Snowflake,
    devOnly: true,
  },
  {
    key: "preferences",
    label: settingsNavigationText("settings-navigation.preferences"),
    icon: Settings2,
    adminOnly: true,
  },
];

/** Every settings group of the active app, before the role decides what is listed. */
export function settingsGroups(
  { appMode, showSupplierTrackingDefaults, canManageCompanyTimezone }: SettingsAccess,
  excelAppearanceLabel: string
): SettingsSidebarGroup[] {
  return [
    {
      label: settingsNavigationText("settings-navigation.general"),
      items: generalItems(),
    },
    {
      label: settingsNavigationText("settings-navigation.usersAccess"),
      items: userItems(),
    },
    {
      label: settingsNavigationText("settings-navigation.tracking"),
      items: showSupplierTrackingDefaults
        ? [
            {
              key: "supplier-tracking-defaults",
              label: settingsNavigationText("settings-navigation.supplierDefaults"),
              icon: MapPin,
              devOnly: true,
            },
          ]
        : [],
    },
    {
      label: settingsNavigationText("settings-navigation.whatsapp"),
      items: [
        {
          key: "scheduled-whatsapp-messages",
          label: settingsNavigationText("settings-navigation.scheduledMessages"),
          icon: MessageSquareText,
          systemAdminOnly: true,
        },
      ],
    },
    {
      label: settingsNavigationText("settings-navigation.accounting"),
      items: [
        {
          key: "recurring-journals",
          label: settingsNavigationText("settings-navigation.recurringJournals"),
          icon: CalendarClock,
          systemAdminOnly: true,
        },
      ],
    },
    {
      label: settingsNavigationText("settings-navigation.tools"),
      items: toolsItems(excelAppearanceLabel),
    },
    {
      label: "POS",
      items: posItems(appMode),
    },
    {
      label: settingsNavigationText("settings-navigation.factory"),
      items: appMode === "factory" ? factoryItems(canManageCompanyTimezone) : [],
    },
    {
      label: settingsNavigationText("settings-navigation.system"),
      items: [
        {
          key: "system",
          label: settingsNavigationText("settings-navigation.systemTools"),
          icon: Wrench,
          systemAdminOnly: true,
        },
      ],
    },
  ];
}

export function allowedSettingsItems(access: SettingsAccess, items: SettingsSidebarItem[]) {
  const { isDeveloperMode, canAccessAdminSections, canAccessSystemTools } = access;
  return items.filter(
    (item) =>
      (!item.devOnly || isDeveloperMode) &&
      (!item.adminOnly || canAccessAdminSections) &&
      (!item.systemAdminOnly || canAccessSystemTools) &&
      (item.key !== "attendance-devices" || canOpenFactoryAttendanceSettings(access))
  );
}
