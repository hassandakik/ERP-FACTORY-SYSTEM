/** Per-user restrictions: which pages, tabs and fields each checkbox grants or hides. */
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import { FACTORY_EMPTY_CONTAINER_GRANT_KEY, isFactoryTabVisibleInProfile } from "@shared/factoryPermissionCatalog";
import { AdvancedRestrictions } from "@/pages/settings/users/AdvancedRestrictions";
import {
  ALL_ERP_PAGES,
  ALL_FACTORY_PAGES,
  ERP_PAGE_GROUPS,
  FACTORY_PAGE_GROUPS,
  FACTORY_TAB_GROUPS,
  FACTORY_TABS,
} from "@/pages/settings/users/UserManagementConstants";
import { renderPage } from "../pageHarness";

interface Saved {
  pages: string[];
  hidden: string[];
  hiddenErp: string[];
  erp: boolean;
  factory: boolean;
}
const none: Saved = { pages: [], hidden: [], hiddenErp: [], erp: true, factory: true };

function Host({ start, flags, report }: { start: Saved; flags: Flags; report: (saved: Saved) => void }) {
  const [pages, setPages] = useState(new Set(start.pages));
  const [hidden, setHidden] = useState(start.hidden);
  const [hiddenErp, setHiddenErp] = useState(start.hiddenErp);
  const [erp, setErp] = useState(start.erp);
  const [factory, setFactory] = useState(start.factory);
  const [openGroups, setOpenGroups] = useState(new Set<string>());
  report({ pages: [...pages], hidden, hiddenErp, erp, factory });
  return (
    <AdvancedRestrictions
      user={{ id: "u1", username: "amina" }}
      isPrivileged={!!flags.privileged}
      isViewOnly={!!flags.viewOnly}
      hasErpAccess={erp}
      hasFactoryAccess={factory}
      setHasErpAccess={setErp}
      setHasFactoryAccess={setFactory}
      pageAccess={pages}
      setPageAccess={setPages}
      hiddenCostFields={hidden}
      setHiddenCostFields={setHidden}
      hiddenErpCostFields={hiddenErp}
      setHiddenErpCostFields={setHiddenErp}
      openTabGroups={openGroups}
      toggleTabGroup={(group) => setOpenGroups((prev) => new Set(prev.has(group) ? [] : [group]))}
    />
  );
}

interface Flags {
  privileged?: boolean;
  viewOnly?: boolean;
}

async function open(start: Partial<Saved> = {}, flags: Flags = {}) {
  let saved: Saved = none;
  const page = renderPage(<Host start={{ ...none, ...start }} flags={flags} report={(next) => (saved = next)} />);
  const header = screen.getByTestId("button-toggle-advanced-restrictions");
  const summary = header.textContent;
  await page.user.click(header);
  return { click: (id: string) => page.user.click(screen.getByTestId(id)), page, summary, saved: () => saved };
}
const slug = (group: string) => group.toLowerCase().replace(/\s+/g, "-");
const keysOf = (pages: readonly { key: string; group: string }[], group: string) =>
  pages.filter((page) => page.group === group).map((page) => page.key);

describe("advanced restrictions", () => {
  it("tells the reader that privileged accounts are never restricted", async () => {
    const view = await open({ hiddenErp: ["sales_profit_cost"] }, { privileged: true });
    expect(view.summary).toContain("No additional restrictions active");
    expect(screen.getByText(/always have full access to all pages/)).toBeInTheDocument();
    expect(screen.queryAllByRole("checkbox")).toEqual([]);
  });

  it("summarises what is allowed and hidden before it is opened", async () => {
    const optIn = FACTORY_TABS.filter((tab) => !isFactoryTabVisibleInProfile(tab, [])).length;
    const view = await open({
      pages: [ALL_ERP_PAGES[0].key],
      hidden: ["inventory_avg_rate", "inventory_total_value", FACTORY_EMPTY_CONTAINER_GRANT_KEY],
      hiddenErp: ["sales_profit_cost"],
    });
    expect(view.summary).toContain("1 page explicitly allowed");
    expect(view.summary).toContain("2 Factory fields hidden · 1 ERP field hidden · Empty Container allowed");
    expect(view.summary).toContain(`${1 + optIn + 2 + 1 + 1} active`);
  });

  it("allows ERP and Factory pages one at a time, by group, and all at once", async () => {
    const view = await open();
    const erpGroup = ERP_PAGE_GROUPS.find((group) => keysOf(ALL_ERP_PAGES, group).length > 1) ?? "";
    const [first, ...rest] = keysOf(ALL_ERP_PAGES, erpGroup);
    await view.click(`checkbox-erp-page-${first}`);
    expect(view.saved().pages).toEqual([first]);
    expect(screen.getByText("partial")).toBeInTheDocument();
    await view.click(`checkbox-erp-group-${slug(erpGroup)}`);
    expect(view.saved().pages).toEqual([first, ...rest]);
    await view.click(`checkbox-erp-group-${slug(erpGroup)}`);
    expect(view.saved().pages).toEqual([]);

    const factoryGroup = FACTORY_PAGE_GROUPS[0];
    await view.click(`checkbox-group-${slug(factoryGroup)}`);
    expect(view.saved().pages.sort()).toEqual(keysOf(ALL_FACTORY_PAGES, factoryGroup).sort());
    await view.click(`checkbox-page-${keysOf(ALL_FACTORY_PAGES, factoryGroup)[0].replace(/\//g, "-")}`);
    expect(view.saved().pages).toHaveLength(keysOf(ALL_FACTORY_PAGES, factoryGroup).length - 1);

    await view.click("button-erp-pages-all");
    await view.click("button-factory-pages-all");
    expect(view.saved().pages).toHaveLength(new Set([...ALL_ERP_PAGES, ...ALL_FACTORY_PAGES].map((p) => p.key)).size);
    await view.click("button-erp-pages-none");
    await view.click("button-factory-pages-none");
    expect(view.saved().pages).toEqual([]);
  });

  it("hides and shows Factory tabs", async () => {
    const view = await open();
    const shown = () => FACTORY_TABS.filter((tab) => isFactoryTabVisibleInProfile(tab, view.saved().hidden));
    await view.click("button-factory-tabs-hide-all");
    expect(shown()).toEqual([]);
    const group = FACTORY_TAB_GROUPS[0];
    const tabs = FACTORY_TABS.filter((tab) => tab.group === group);
    await view.click(`button-tabs-show-all-${group}`);
    expect(shown()).toEqual(tabs);
    await view.click(`group-tabs-${slug(group)}`);
    await view.click(`checkbox-tab-${tabs[0].key}`);
    expect(shown()).toEqual(tabs.slice(1));
    await view.click(`button-tabs-hide-all-${group}`);
    expect(shown()).toEqual([]);
    await view.click("button-factory-tabs-show-all");
    expect(shown()).toEqual(FACTORY_TABS);
  });

  it("hides fields when their text is clicked, and shows them again", async () => {
    const view = await open();
    await view.page.user.click(screen.getByText("Avg Rate Column"));
    await view.page.user.click(screen.getByText("Show only entries they created"));
    await view.page.user.click(screen.getByText("Sales Cost/Profit Columns"));
    await view.click("checkbox-cost-hide_export_selling_price");
    await view.click("checkbox-cost-hide_export_cost_price");
    expect(view.saved()).toMatchObject({
      hidden: ["inventory_avg_rate", "daybook_own_only", "hide_export_selling_price", "hide_export_cost_price"],
      hiddenErp: ["sales_profit_cost"],
    });
    await view.click("checkbox-cost-inventory_avg_rate");
    await view.click("checkbox-erp-cost-sales_profit_cost");
    expect(view.saved().hidden).not.toContain("inventory_avg_rate");
    expect(view.saved().hiddenErp).toEqual([]);
  });

  it("grants and removes Empty Container", async () => {
    const view = await open();
    await view.click("checkbox-allow-empty-container");
    expect(view.saved().hidden).toEqual([FACTORY_EMPTY_CONTAINER_GRANT_KEY]);
    await view.click("checkbox-allow-empty-container");
    expect(view.saved().hidden).toEqual([]);
  });

  it("does not offer page or container grants to View Only users", async () => {
    const view = await open({ pages: [ALL_ERP_PAGES[0].key] }, { viewOnly: true });
    expect(view.summary).not.toContain("explicitly allowed");
    expect(screen.getByTestId("view-only-all-erp-pages")).toBeInTheDocument();
    expect(screen.queryByTestId("button-erp-pages-all")).toBeNull();
    expect(screen.queryByTestId("checkbox-allow-empty-container")).toBeNull();
  });

  it("applies the Pressing Operator preset", async () => {
    const view = await open({ pages: ["x"], hidden: ["hide_tab_stockentry_entry", "daybook_own_only"] });
    await view.click("button-apply-pressing-operator-preset");
    expect(view.saved()).toEqual({
      pages: ["factory/stock-entry"],
      hidden: [
        "daybook_own_only",
        "hide_tab_stockentry_history",
        "hide_tab_stockentry_ground_scan",
        "hide_tab_stockentry_daily_scan",
      ],
      hiddenErp: [],
      erp: false,
      factory: true,
    });
    expect(screen.queryByTestId("button-erp-pages-all")).toBeNull();
  });
});
