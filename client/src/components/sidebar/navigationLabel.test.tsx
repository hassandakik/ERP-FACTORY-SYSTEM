import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ERP_NAV_SECTIONS, ERP_PINNED_ITEMS, ERP_UTILITY_ITEMS } from "@/app/erpPageRegistry";
import {
  PROPERTIES_NAV_SECTIONS,
  PROPERTIES_PINNED_DEFAULTS,
  PROPERTIES_UTILITY_ITEMS,
} from "@/components/PropertiesSidebar";
import { shellCatalog } from "@/i18n/catalog/shell";
import { setInterfaceLanguage } from "@/i18n/interfaceLanguageStore";
import { SUPPLIER_PARTNER_SECTIONS } from "@/lib/supplier-partner-navigation";
import type { NavSection } from "@/components/sidebar/sidebarPrimitives";
import { useNavigationLabel } from "./navigationLabel";
import { FACTORY_PINNED_PAGES, FACTORY_SIDEBAR_PAGES } from "@shared/factoryAccessRegistry";

const sectionTitles = (sections: readonly NavSection[]) =>
  sections.flatMap((section) => [section.label, ...section.items.map((item) => item.title)]);

const MENU_TITLES = [
  ...[...ERP_PINNED_ITEMS, ...ERP_UTILITY_ITEMS].map((item) => item.title),
  ...sectionTitles(ERP_NAV_SECTIONS),
  ...[...PROPERTIES_PINNED_DEFAULTS, ...PROPERTIES_UTILITY_ITEMS].map((item) => item.title),
  ...sectionTitles(PROPERTIES_NAV_SECTIONS),
  ...sectionTitles(SUPPLIER_PARTNER_SECTIONS),
  ...[...FACTORY_PINNED_PAGES, ...FACTORY_SIDEBAR_PAGES].flatMap((page) => [page.group, page.label]),
];

describe("navigation labels", () => {
  afterEach(() => setInterfaceLanguage("en"));

  it("keeps the English menu titles exactly as registered", () => {
    const { result } = renderHook(() => useNavigationLabel());
    for (const title of MENU_TITLES) expect(result.current(title)).toBe(title);
  });

  it("shows every registered menu title in Arabic", async () => {
    await shellCatalog.load("ar");
    setInterfaceLanguage("ar");
    const { result } = renderHook(() => useNavigationLabel());
    const untranslated = [...new Set(MENU_TITLES)].filter((title) => !/[\u0600-\u06ff]/.test(result.current(title)));
    expect(untranslated).toEqual([]);
  });
});
