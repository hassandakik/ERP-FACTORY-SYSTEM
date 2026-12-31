import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { DAILY_SECTION, dailyMenuSections } from "./dailyMenu";
import { sidebarPathMatches, type NavSection } from "./SidebarSectionGroup";

export function useOpenSections(
  visibleSections: NavSection[],
  options: { defaultFirstWhenNoneActive?: boolean; alwaysOpen?: string } = {}
) {
  const [location] = useLocation();
  const activeSection = visibleSections.find((s) => s.items.some((i) => sidebarPathMatches(location, i.url)));
  const initialLabel =
    activeSection?.label ?? (options.defaultFirstWhenNoneActive ? visibleSections[0]?.label : undefined);
  const [openSections, setOpenSections] = useState<Set<string>>(
    () => new Set([initialLabel, options.alwaysOpen].filter((label) => label !== undefined))
  );

  const activeLabel = activeSection?.label;
  useEffect(() => {
    if (!activeLabel) return;
    setOpenSections((prev) => {
      if (prev.has(activeLabel)) return prev;
      const next = new Set(prev);
      next.add(activeLabel);
      return next;
    });
  }, [activeLabel]);

  const toggleSection = (label: string) =>
    setOpenSections((prev) => {
      const next = new Set(prev);
      if (next.has(label)) next.delete(label);
      else next.add(label);
      return next;
    });

  return { openSections, toggleSection };
}

/** The menu as this role sees it, with its daily pages open. */
export function useDailyMenu(visibleSections: NavSection[], role: string | null | undefined) {
  const menuSections = dailyMenuSections(visibleSections, role);
  return { menuSections, ...useOpenSections(menuSections, { alwaysOpen: DAILY_SECTION }) };
}
