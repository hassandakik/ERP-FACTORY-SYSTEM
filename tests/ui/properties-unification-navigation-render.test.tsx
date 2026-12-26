/**
 * Behavioural replacements for the source-text checks that used to live in
 * tests/properties-unification-navigation.test.ts:
 *  - "sends unknown routes to the Properties home" (PropertiesRoutes.tsx maps
 *    PROPERTIES_LEGACY_RENTAL_REDIRECTS to <Redirect replace to={to} />, and
 *    falls back to <Redirect replace to="/properties/daybook" />)
 *    -> the real PropertiesRoutes is rendered in the page harness's memory
 *    router: an unknown /properties path lands on /properties/daybook (the
 *    Daybook renders), and every legacy rental URL
 *    lands on its replacement target with the Rentals hub on the right tab, all
 *    as replacements (no extra history entry).
 *  - "pins sidebar icons by pathname, so manifest ordering cannot change visual
 *    meaning" (PropertiesSidebar.tsx uses pinnedIconsByPath, not
 *    pinnedIcons[index]) -> the sidebar renders each pinned manifest path with
 *    its own icon, and after the user drags the pinned links into reverse order
 *    each link still carries its own icon. (Reversing the manifest itself would
 *    need a module mock, so that variant is not exercised here.)
 */
import React from "react";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PropertiesRoutes } from "@/app/PropertiesRoutes";
import { PropertiesSidebar, PROPERTIES_PINNED_DEFAULTS } from "@/components/PropertiesSidebar";
import { SidebarProvider } from "@/components/ui/sidebar";
import { PROPERTIES_LEGACY_RENTAL_REDIRECTS } from "@/properties/config/propertiesNavigation";
import { renderPage } from "./pageHarness";
import { journalApi, jv } from "./daybook/journalFixtures";
import { entry, voucher } from "./daybook/daybookFixtures";
import { canNavigateProperties, getPropertiesParentRoute } from "@/properties/config/propertiesNavigation";

const propertiesCompany = { id: 4, code: "PC", name: "Properties Co", companyType: "properties" } as const;

function mountRoutes(route: string) {
  return renderPage(<PropertiesRoutes user={{ role: "Admin" }} />, {
    route,
    company: propertiesCompany,
    api: (api) => api.get("/api/my-erp-pages", { fullAccess: true, pageKeys: [] }),
  });
}

describe("Properties route redirects", () => {
  it("replaces an unknown Properties path with the Properties home", async () => {
    const page = mountRoutes("/properties/not-a-page");
    await waitFor(() => expect(page.path()).toBe("/properties/daybook"));
    expect(await screen.findByTestId("button-view-detailed")).toBeInTheDocument();
    expect(screen.queryByTestId("properties-rentals-hub")).not.toBeInTheDocument();
  });

  it("opens the Properties dashboard at its own route", async () => {
    const page = mountRoutes("/properties/dashboard");
    expect(await screen.findByTestId("kpi-total-income")).toBeInTheDocument();
    expect(page.path()).toBe("/properties/dashboard");
  });

  it.each(Object.entries(PROPERTIES_LEGACY_RENTAL_REDIRECTS))(
    "replaces legacy rental URL %s with %s",
    async (from, to) => {
      const page = mountRoutes(from);
      await waitFor(() => expect(page.path()).toBe(to));
      expect(await screen.findByTestId("properties-rentals-hub")).toBeInTheDocument();
      expect(screen.queryByTestId("button-view-detailed")).not.toBeInTheDocument();
    }
  );
});

describe("Properties All Daybook", () => {
  const route = "/properties/transaction-journal";
  const payment = jv(101, "Payment", "250");
  const offload = jv(-20, "Offload", "0", 4, { entryType: "offload", offloadId: 20, containerId: 22 });

  function openJournal() {
    sessionStorage.clear();
    return renderPage(<PropertiesRoutes user={{ role: "Admin" }} />, {
      route,
      appMode: "properties",
      company: propertiesCompany,
      api: journalApi(
        {
          vouchers: [payment, offload],
          total: 2,
          page: 1,
          totalPages: 1,
          companies: [propertiesCompany],
          summary: [],
        },
        (api) => {
          api.get("/api/vouchers/:id", voucher(101, "Payment", "250", { companyId: 4 }));
          api.get("/api/vouchers/:id/view-entries", { entries: [entry(11, "Properties rent", "250", "0")] });
          api.get("/api/ledger-accounts", []);
          api.get("/api/bank-accounts", []);
          api.get("/api/employees", []);
          api.get("/api/offloads/20", {
            id: 20,
            companyId: 4,
            containerId: 22,
            containerNumber: "MSKU22",
            totalBales: "0",
            offloadedAt: "2026-03-20T00:00:00.000Z",
            items: [],
            additionalCharges: [],
          });
        }
      ),
    });
  }

  it("begins with the active Properties company and previews its voucher without switching", async () => {
    const page = openJournal();
    await screen.findByTestId("transaction-journal-page");
    expect(page.api.callsTo("GET", "/api/global/transactions")[0]?.query.get("companyIds")).toBe("4");
    await page.user.click((await screen.findAllByTitle("View detail"))[0]);
    // The loading dialog has the same name and is replaced once the voucher arrives.
    await waitFor(() => {
      expect(screen.getByRole("dialog", { name: "Voucher Details" })).toBeInTheDocument();
      expect(screen.queryByText("Loading voucher details…")).toBeNull();
    });
    expect(page.path()).toBe(route);
    expect(page.writes()).toEqual([]);
  });

  it.each([
    ["View offload", "/properties/offloads/20"],
    ["Open container", "/properties/containers/22"],
    ["Open in Daybook", "/properties/daybook?viewVoucherId=101&companyId=4"],
  ])("opens %s inside Properties", async (title, href) => {
    const page = openJournal();
    await page.user.click((await screen.findAllByTitle(title))[0]);
    await waitFor(() => expect(page.path()).toBe(href));
    if (title === "View offload") {
      expect(await screen.findByRole("heading", { name: "MSKU22" })).toBeInTheDocument();
    }
    expect(page.writes()).toEqual([]);
  });

  it("blocks restricted and unassigned roles and gives the link a Properties parent", () => {
    expect(canNavigateProperties(route, null, { ...propertiesCompany, role: "ERP Tester" })).toBe(false);
    expect(canNavigateProperties(route, null, { ...propertiesCompany, role: "POS" })).toBe(false);
    expect(canNavigateProperties(route, null, { ...propertiesCompany, role: undefined })).toBe(false);
    expect(canNavigateProperties(route, null, { ...propertiesCompany, role: "Admin" })).toBe(true);
    expect(getPropertiesParentRoute(route)).toBe("/properties/daybook");
  });
});

describe("Properties pinned sidebar icons", () => {
  // Same pinned links, order and icons as the ERP sidebar.
  const expectedIcon: Record<string, string> = {
    tracking: "lucide-ship",
    dashboard: "lucide-layout-dashboard",
    agents: "lucide-user-round",
    "global-ledger": "lucide-user-round",
    daybook: "lucide-book",
    "transaction-journal": "lucide-scroll-text",
    vouchers: "lucide-receipt",
  };

  function readSidebar() {
    const order = screen
      .getAllByRole("link")
      .map((link) => link.getAttribute("data-testid")?.replace("link-properties-", "") ?? "")
      .filter((name) => name in expectedIcon);
    const icons: Record<string, string> = {};
    for (const name of Object.keys(expectedIcon)) {
      const svg = screen.getByTestId(`link-properties-${name}`).querySelector("svg");
      icons[name] = [...(svg?.classList ?? [])].find((cls) => cls.startsWith("lucide-")) ?? "";
    }
    return { icons, order };
  }

  function renderSidebar() {
    return renderPage(
      <SidebarProvider>
        <PropertiesSidebar user={{ id: "u1", username: "rania", role: "Admin" }} onLogout={vi.fn()} />
      </SidebarProvider>,
      { route: "/properties/accounts", company: propertiesCompany }
    );
  }

  /** Drag `name`'s grip handle onto `target`'s row, as a mouse user reorders pins. */
  function drag(name: string, target: string) {
    const grip = screen.getByTestId(`link-properties-${name}`).previousElementSibling as HTMLElement;
    fireEvent.dragStart(grip);
    fireEvent.drop(screen.getByTestId(`link-properties-${target}`).parentElement as HTMLElement);
  }

  it("pins the canonical icons to the manifest's pinned paths", () => {
    expect(PROPERTIES_PINNED_DEFAULTS.map((item) => item.url.split("/").pop())).toEqual(Object.keys(expectedIcon));
    renderSidebar();
    const canonical = readSidebar();
    expect(canonical.order).toEqual(Object.keys(expectedIcon));
    expect(canonical.icons).toEqual(expectedIcon);
  });

  it("keeps each pinned link's icon when the pinned order is reversed", () => {
    renderSidebar();
    const names = Object.keys(expectedIcon);
    // Move each later link to the top in turn, which reverses the list.
    for (const name of names.slice(1)) drag(name, readSidebar().order[0]);
    const reordered = readSidebar();
    // The reversed order really reached the sidebar, yet every link kept its icon.
    expect(reordered.order).toEqual([...names].reverse());
    expect(reordered.icons).toEqual(expectedIcon);
    expect(JSON.parse(window.localStorage.getItem("properties-pinned-order-erp") ?? "[]")).toEqual(
      PROPERTIES_PINNED_DEFAULTS.map((item) => item.url).reverse()
    );
  });
});
