// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { ERP_NAV_SECTIONS, ERP_PINNED_ITEMS } from "@/components/AppSidebar";
import { FACTORY_NAV_SECTIONS, collapseFactorySalesDispatchNav } from "@/components/FactorySidebar";

function groupFor(
  sections: ReadonlyArray<{ label: string; items: ReadonlyArray<{ url: string }> }>,
  url: string
): string | undefined {
  return sections.find((section) => section.items.some((item) => item.url === url))?.label;
}

describe("sidebar navigation grouping", () => {
  it("keeps the ERP menu to five daily pages and six groups", () => {
    expect(ERP_PINNED_ITEMS.map((item) => item.url)).toEqual([
      "/financial-overview",
      "/daybook",
      "/vouchers",
      "/global-ledger",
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
    expect(groupFor(ERP_NAV_SECTIONS, "/agents")).toBe("Accounting");
    expect(groupFor(ERP_NAV_SECTIONS, "/accounting/toolbox")).toBe("Accounting");
    expect(groupFor(ERP_NAV_SECTIONS, "/sales-report")).toBe("Reports");
    expect(groupFor(ERP_NAV_SECTIONS, "/supplier-profit-check")).toBe("Reports");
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

  it("places comparison links, Stock Query and Tickets in the final Others section", () => {
    const others = FACTORY_NAV_SECTIONS.at(-1);
    expect(others?.label).toBe("Others");
    expect(others?.items.map((item) => item.title)).toEqual([
      "Comparison",
      "Product Comparison",
      "Finalized Sale Returns",
      "Stock Query",
      "Ticket Management",
    ]);
    expect(groupFor(FACTORY_NAV_SECTIONS, "/factory/others?tab=comparison")).toBe("Others");
    expect(groupFor(FACTORY_NAV_SECTIONS, "/factory/others?tab=product-comparison")).toBe("Others");
    expect(groupFor(FACTORY_NAV_SECTIONS, "/factory/tickets")).toBe("Others");
    expect(groupFor(FACTORY_NAV_SECTIONS, "/factory/stock-query")).toBe("Others");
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
