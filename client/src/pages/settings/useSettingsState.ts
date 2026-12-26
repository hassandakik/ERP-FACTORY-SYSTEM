import { useLocation } from "wouter";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { useHubQueryState } from "@/hooks/use-hub-query-state";
import { getExcelAppearanceCopy } from "@/i18n/excelAppearanceTranslations";
import { allowedSettingsItems, settingsGroups } from "./settingsNavigation";
import { useSettingsAccess } from "./useSettingsAccess";

/** Settings navigation: which sections the user sees and which one is open. */
export function useSettingsState() {
  const { language } = useApplicationLanguage();
  const [, navigate] = useLocation();
  const access = useSettingsAccess();
  const sidebarGroups = settingsGroups(access, getExcelAppearanceCopy(language).title);

  // Non-developers should never see headings with no accessible Settings pages.
  // Developers retain the full Settings taxonomy, including empty groups.
  const visibleSidebarGroups = sidebarGroups
    .map((group) => ({ ...group, items: allowedSettingsItems(access, group.items) }))
    .filter((group) => access.isDeveloperMode || group.items.length > 0);

  // The open section lives in ?section= so a reload or shared link reopens it.
  // Until the signed-in user loads, role-gated sections are kept, not stripped.
  const knownSectionKeys = sidebarGroups.flatMap((group) =>
    group.items.filter((item) => !item.href).map((item) => item.key)
  );
  const allowedSectionKeys = sidebarGroups.flatMap((group) =>
    allowedSettingsItems(access, group.items)
      .filter((item) => !item.href)
      .map((item) => item.key)
  );
  const [requestedSection, setActiveSection] = useHubQueryState<string>({
    key: "section",
    allowedValues: [...(access.userLoaded ? allowedSectionKeys : knownSectionKeys), "floating-widgets"],
    knownValues: [...knownSectionKeys, "floating-widgets"],
    defaultValue: "users-permissions",
    clearKeys: ["tab"],
    omitDefault: true,
  });

  // Keep shared links and bookmarks from the former widget section working.
  const activeSection = requestedSection === "floating-widgets" ? "preferences" : requestedSection;

  const openSection = (key: string) => {
    const item = visibleSidebarGroups.flatMap((group) => group.items).find((entry) => entry.key === key);
    if (!item) return;
    if (item.href) {
      navigate(item.href);
      return;
    }
    setActiveSection(key);
  };

  const activeSectionLabel = visibleSidebarGroups
    .flatMap((group) => group.items)
    .find((item) => item.key === activeSection)?.label;
  return { access, visibleSidebarGroups, activeSection, openSection, activeSectionLabel };
}
