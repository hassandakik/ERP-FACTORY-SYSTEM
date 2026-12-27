import { describe, expect, it } from "vitest";
import { sidebarLinkIsActive } from "./SidebarSectionGroup";

describe("sidebarLinkIsActive", () => {
  const links = [
    "/factory/others?tab=comparison",
    "/factory/others?tab=product-comparison",
    "/factory/others?tab=sale-returns",
  ];

  it("highlights only the link of the open tab", () => {
    expect(links.filter((href) => sidebarLinkIsActive("/factory/others", "tab=product-comparison", href))).toEqual([
      "/factory/others?tab=product-comparison",
    ]);
  });

  it("ignores query parameters the link does not name", () => {
    expect(sidebarLinkIsActive("/factory/others", "tab=comparison&from=2026-01-01", links[0])).toBe(true);
    expect(sidebarLinkIsActive("/stock", "tab=items", "/stock")).toBe(true);
    expect(sidebarLinkIsActive("/stock", "tab=items", "/inventory")).toBe(false);
  });
});
