import { describe, expect, it } from "vitest";
import { getPropertiesVisibleNavSections } from "../client/src/components/PropertiesSidebar";
import { isFactoryPageUrlVisible } from "../client/src/components/factoryNavVisibility";
import { getNavPath } from "../client/src/components/notificationsCenterPresentation";
import { isErpNavigationItemVisible } from "../shared/erpNavigationPolicy";
import { isHiddenPage } from "../shared/hiddenPages";

const ERP_PAGES = [
  "/tickets",
  "/cost-centers",
  "/accounting/toolbox",
  "/supplier-profit-reconciliation",
  "/item-market-analysis",
];

describe("hidden pages", () => {
  it.each(ERP_PAGES)("hides %s from every ERP role", (path) => {
    for (const role of ["Developer", "Admin", "Owner", "Manager", "Normal User", "POS"]) {
      expect(
        isErpNavigationItemVisible({ role, path, companyType: "erp", access: { fullAccess: true, pageKeys: [] } })
      ).toBe(false);
    }
  });

  it("hides them in Factory and Properties too", () => {
    const factory = { myAccess: { fullAccess: true, pageKeys: [], hiddenCostFields: [] }, settings: {}, isAdmin: true };
    for (const path of ["/factory/tickets", "/factory/cost-centers", "/factory/accounting/toolbox"])
      expect(isFactoryPageUrlVisible(path, { ...factory, role: "Developer" })).toBe(false);
    expect(isFactoryPageUrlVisible("/factory/accounts", { ...factory, role: "Developer" })).toBe(true);
    const properties = getPropertiesVisibleNavSections(true, true).flatMap((section) => section.items);
    expect(properties.length).toBeGreaterThan(0);
    expect(properties.filter((item) => isHiddenPage(item.url))).toEqual([]);
  });

  it("gives an old ticket notice no link", () => {
    const notice = { eventType: "TICKET_CREATED", entityType: "support_ticket", entityId: 44 };
    expect(getNavPath(notice as Parameters<typeof getNavPath>[0], false)).toBeNull();
  });

  it("matches sub-pages and query strings but not similar or neighbouring pages", () => {
    expect(isHiddenPage("/tickets/new")).toBe(true);
    expect(isHiddenPage("/factory/tickets?ticketId=4")).toBe(true);
    for (const path of ["/tickets-archive", "/accounting/open-items", "/factory/accounts", "/supplier-profit-check"])
      expect(isHiddenPage(path)).toBe(false);
  });
});
