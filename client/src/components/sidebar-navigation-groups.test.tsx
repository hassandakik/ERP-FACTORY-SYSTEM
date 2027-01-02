// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { ERP_NAV_SECTIONS, ERP_PINNED_ITEMS } from "@/components/AppSidebar";
import { dailyMenuSections } from "@/components/sidebar/dailyMenu";
import { FACTORY_NAV_SECTIONS, collapseFactorySalesDispatchNav } from "@/components/FactorySidebar";

function groupFor(
  sections: ReadonlyArray<{ label: string; items: ReadonlyArray<{ url: string }> }>,
  url: string
): string | undefined {
  return sections.find((section) => section.items.some((item) => item.url === url))?.label;
}

describe("daily menu", () => {
  const all = FACTORY_NAV_SECTIONS;
  const urls = (sections: ReadonlyArray<{ items: ReadonlyArray<{ url: string }> }>) =>
    sections.flatMap((section) => section.items.map((item) => item.url)).sort();

  it.each(["Manager", "Normal User", "View Only"])("splits a %s menu into daily and more, losing no page", (role) => {
    const menu = dailyMenuSections(all, role);
    expect(menu.map((section) => section.label)).toEqual(["Daily pages", "More pages"]);
    expect(groupFor(menu, "/factory/stock-entry")).toBe("Daily pages");
    expect(groupFor(menu, "/factory/stock-allocation-v5")).toBe("More pages");
    expect(urls(menu)).toEqual(urls(all));
  });

  it.each(["Admin", "Owner", "Developer"])("keeps every group for %s", (role) => {
    expect(dailyMenuSections(all, role)).toBe(all);
  });

  it("leaves a short menu alone", () => {
    const short = all.slice(0, 1);
    expect(dailyMenuSections(short, "Manager")).toBe(short);
  });
});

describe("sidebar navigation grouping", () => {
  it("keeps the ERP menu to seven daily pages and six groups", () => {
    expect(ERP_PINNED_ITEMS.map((item) => item.url)).toEqual([
      "/financial-overview",
      "/daybook",
      "/transaction-journal",
      "/vouchers",
      "/global-ledger",
      "/agents",
      "/tracking",
    ]);
    expect(ERP_NAV_SECTIONS.map((section) => section.label)).toEqual([
      "Inventory",
      "Sales & POS",
      "Accounting",
      "Reports",
      "Rentals",
      "Tools",
    ]);
  });

  it("still lists every ERP page of the longer menu, each once", () => {
    const urls = [...ERP_PINNED_ITEMS, ...ERP_NAV_SECTIONS.flatMap((section) => section.items)].map((item) => item.url);
    expect([...urls].sort()).toEqual([
      "/accounting/toolbox",
      "/accounts",
      "/agents",
      "/ai-command-center",
      "/ai-validation",
      "/analytics",
      "/bulk-stock-correction",
      "/cost-centers",
      "/daybook",
      "/erp/rental/shops",
      "/financial-overview",
      "/global-ledger",
      "/inventory",
      "/item-market-analysis",
      "/live-sheets",
      "/optional-vouchers",
      "/parties",
      "/payroll",
      "/pos",
      "/pos-item-replacement",
      "/sales-report",
      "/sales-tools",
      "/spreadsheet",
      "/stock",
      "/stock-in-sales-report",
      "/stock-summary-profitability",
      "/supplier-profit-check",
      "/supplier-profit-reconciliation",
      "/supplier-returns",
      "/tickets",
      "/tracking",
      "/transaction-journal",
      "/vouchers",
    ]);
  });

  it("files the accounting, report and tool pages under one group each", () => {
    expect(groupFor(ERP_NAV_SECTIONS, "/agents")).toBeUndefined();
    expect(groupFor(ERP_NAV_SECTIONS, "/transaction-journal")).toBeUndefined();
    expect(groupFor(ERP_NAV_SECTIONS, "/accounting/toolbox")).toBe("Accounting");
    expect(groupFor(ERP_NAV_SECTIONS, "/sales-report")).toBe("Reports");
    expect(groupFor(ERP_NAV_SECTIONS, "/supplier-profit-check")).toBe("Reports");
    expect(groupFor(ERP_NAV_SECTIONS, "/stock-summary-profitability")).toBe("Reports");
    expect(groupFor(ERP_NAV_SECTIONS, "/spreadsheet")).toBe("Tools");
    expect(groupFor(ERP_NAV_SECTIONS, "/tickets")).toBe("Tools");
  });

  it("moves Bale Explorer into Factory Production", () => {
    expect(groupFor(FACTORY_NAV_SECTIONS, "/factory/bales-hub")).toBe("Production");
  });

  it("keeps inventory workspaces and moves embedded Overview tabs out of the sidebar", () => {
    expect(groupFor(FACTORY_NAV_SECTIONS, "/factory/stock-allocation-v5")).toBe("Inventory");
    expect(groupFor(FACTORY_NAV_SECTIONS, "/factory/location-inventory")).toBe("Inventory");
    expect(groupFor(FACTORY_NAV_SECTIONS, "/factory/sheets-sacks")).toBeUndefined();
    expect(groupFor(FACTORY_NAV_SECTIONS, "/factory/monthly-production-matrix")).toBeUndefined();
  });

  it("keeps the factory menu to six groups, with analysis in one of them", () => {
    expect(FACTORY_NAV_SECTIONS.map((section) => section.label)).toEqual([
      "Production",
      "Inventory",
      "Sales & Loading",
      "Finance",
      "Reports",
      "Rentals",
    ]);
    const reports = FACTORY_NAV_SECTIONS.find((section) => section.label === "Reports");
    expect(reports?.items.slice(0, 3).map((item) => item.title)).toEqual([
      "Comparison",
      "Product Comparison",
      "Finalized Sale Returns",
    ]);
    expect(groupFor(FACTORY_NAV_SECTIONS, "/factory/analytics")).toBe("Reports");
    expect(groupFor(FACTORY_NAV_SECTIONS, "/factory/intelligence/kpis")).toBe("Reports");
    expect(groupFor(FACTORY_NAV_SECTIONS, "/factory/stock-summary-profitability")).toBeUndefined();
    expect(groupFor(FACTORY_NAV_SECTIONS, "/factory/tickets")).toBe("Finance");
    expect(groupFor(FACTORY_NAV_SECTIONS, "/factory/stock-query")).toBe("Inventory");
  });

  it("combines Factory POS and Waste Dispatch in Sales & Loading", () => {
    const section = FACTORY_NAV_SECTIONS.find((item) => item.label === "Sales & Loading");
    expect(section?.items.filter((item) => item.title === "POS & Dispatch")).toHaveLength(2);
    expect(groupFor(FACTORY_NAV_SECTIONS, "/factory/waste-dispatch")).toBe("Sales & Loading");
    expect(groupFor(FACTORY_NAV_SECTIONS, "/factory/pos")).toBe("Sales & Loading");
    const both = section?.items.filter((item) => item.title === "POS & Dispatch") ?? [];
    expect(collapseFactorySalesDispatchNav(both, "/factory/pos").map((item) => item.url)).toEqual(["/factory/pos"]);
    expect(collapseFactorySalesDispatchNav(both, "/factory/waste-dispatch").map((item) => item.url)).toEqual([
      "/factory/waste-dispatch",
    ]);
  });
});
