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

describe("Properties pinned sidebar icons", () => {
  const expectedIcon: Record<string, string> = {
    dashboard: "lucide-layout-dashboard",
    daybook: "lucide-book-open",
    agents: "lucide-user-round",
    rentals: "lucide-building-complex", // Building2
    accounts: "lucide-landmark",
    vouchers: "lucide-file-text",
    analytics: "lucide-chart-no-axes-column", // BarChart2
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
        <PropertiesSidebar user={{ id: "u1", username: "rania", role: "Admin" } as never} onLogout={vi.fn()} />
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
    expect(JSON.parse(window.localStorage.getItem("properties-pinned-order") ?? "[]")).toEqual(
      PROPERTIES_PINNED_DEFAULTS.map((item) => item.url).reverse()
    );
  });
});
