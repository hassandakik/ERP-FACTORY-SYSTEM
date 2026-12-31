import { DAILY_SECTION, dailyMenuSections } from "./dailyMenu";
import type { NavSection } from "./SidebarSectionGroup";
import { useOpenSections } from "./useOpenSections";

/** The menu as this role sees it, with its daily pages open. */
export function useDailyMenu(visibleSections: NavSection[], role: string | null | undefined) {
  const menuSections = dailyMenuSections(visibleSections, role);
  return { menuSections, ...useOpenSections(menuSections, { alwaysOpen: DAILY_SECTION }) };
}
