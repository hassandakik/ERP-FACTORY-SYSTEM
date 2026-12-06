/**
 * Behavioural replacements for the source-text checks that used to live in
 * tests/properties-unification-navigation.test.ts:
 *  - "sends the retired compatibility dashboard to the Properties home"
 *    (PropertiesRoutes.tsx contains the /properties/dashboard Redirect, maps
 *    PROPERTIES_LEGACY_RENTAL_REDIRECTS to <Redirect replace to={to} />, and
 *    falls back to <Redirect replace to="/properties/daybook" />)
 *    -> PropertiesRoutes is rendered in a memory router: /properties/dashboard
 *    and an unknown /properties path land on /properties/daybook, and every
 *    legacy rental URL lands on its replacement target, all as replacements
 *    (no extra history entry).
 *  - "pins sidebar icons by pathname, so manifest ordering cannot change visual
 *    meaning" (PropertiesSidebar.tsx uses pinnedIconsByPath, not
 *    pinnedIcons[index]) -> the sidebar is rendered with the pinned manifest
 *    entries reversed, and each pinned link still carries its own icon.
 */
import React from "react";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Router, useLocation, useSearch } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PROPERTIES_LEGACY_RENTAL_REDIRECTS } from "@/properties/config/propertiesNavigation";

vi.mock("@/contexts/ApplicationLanguageContext", () => ({
  useApplicationLanguage: () => ({ language: "en", t: (key: string) => key }),
  useOptionalApplicationLanguage: () => null,
}));
const company = vi.hoisted(() => ({
  selectedCompany: { id: 4, name: "Properties Co", companyType: "properties", role: "Admin" },
}));
vi.mock("@/contexts/CompanyContext", () => ({ useCompany: () => company, useOptionalCompany: () => company }));
vi.mock("@/lazyPages", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lazyPages")>()),
  PropertiesDaybook: () => <div data-testid="page-daybook" />,
}));
vi.mock("@/pages/properties/PropertiesRentalsHub", () => ({
  default: () => <div data-testid="page-rentals" />,
}));

function LocationProbe() {
  const [location] = useLocation();
  const search = useSearch();
  return <output data-testid="location">{search ? `${location}?${search}` : location}</output>;
}

function client() {
  return new QueryClient({ defaultOptions: { queries: { retry: false, queryFn: () => new Promise(() => {}) } } });
}

async function mountRoutes(path: string) {
  const { PropertiesRoutes } = await import("@/app/PropertiesRoutes");
  const memory = memoryLocation({ path, record: true });
  render(
    <QueryClientProvider client={client()}>
      <Router hook={memory.hook} searchHook={memory.searchHook}>
        <PropertiesRoutes user={{ role: "Admin" } as never} />
        <LocationProbe />
      </Router>
    </QueryClientProvider>
  );
  return memory;
}

beforeEach(() => window.history.replaceState({}, "", "/"));
afterEach(() => {
  cleanup();
  vi.doUnmock("@/properties/config/propertiesNavigation");
  vi.resetModules();
});

describe("Properties route redirects", () => {
  it.each(["/properties/dashboard", "/properties/not-a-page"])("replaces %s with the Properties home", async (path) => {
    const memory = await mountRoutes(path);
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent(/^\/properties\/daybook$/));
    expect(await screen.findByTestId("page-daybook")).toBeInTheDocument();
    expect(memory.history).toEqual(["/properties/daybook"]);
  });

  it.each(Object.entries(PROPERTIES_LEGACY_RENTAL_REDIRECTS))(
    "replaces legacy rental URL %s with %s",
    async (from, to) => {
      const memory = await mountRoutes(from);
      await waitFor(() => expect(screen.getByTestId("location").textContent).toBe(to));
      expect(await screen.findByTestId("page-rentals")).toBeInTheDocument();
      expect(memory.history).toEqual([to]);
    }
  );
});

describe("Properties pinned sidebar icons", () => {
  const expectedIcon: Record<string, string> = {
    daybook: "lucide-book-open",
    agents: "lucide-user-round",
    rentals: "lucide-building-complex", // Building2
    accounts: "lucide-landmark",
    vouchers: "lucide-file-text",
    analytics: "lucide-chart-no-axes-column", // BarChart2
  };

  async function renderSidebarIcons() {
    const { PropertiesSidebar } = await import("@/components/PropertiesSidebar");
    const { SidebarProvider } = await import("@/components/ui/sidebar");
    const memory = memoryLocation({ path: "/properties/accounts" });
    render(
      <QueryClientProvider client={client()}>
        <Router hook={memory.hook} searchHook={memory.searchHook}>
          <SidebarProvider>
            <PropertiesSidebar user={{ id: "u1", username: "rania", role: "Admin" } as never} onLogout={vi.fn()} />
          </SidebarProvider>
        </Router>
      </QueryClientProvider>
    );
    const icons: Record<string, string> = {};
    const order = screen
      .getAllByRole("link")
      .map((link) => link.getAttribute("data-testid")?.replace("link-properties-", "") ?? "")
      .filter((name) => name in expectedIcon);
    for (const name of Object.keys(expectedIcon)) {
      const link = await screen.findByTestId(`link-properties-${name}`);
      const svg = link.querySelector("svg");
      icons[name] = [...(svg?.classList ?? [])].find((cls) => cls.startsWith("lucide-")) ?? "";
    }
    return { icons, order };
  }

  it("keeps each pinned link's icon when the manifest order is reversed", async () => {
    window.localStorage.clear();
    const canonical = await renderSidebarIcons();
    cleanup();
    expect(canonical.order).toEqual(Object.keys(expectedIcon));
    expect(canonical.icons).toEqual(expectedIcon);

    vi.resetModules();
    vi.doMock("@/properties/config/propertiesNavigation", async (importOriginal) => {
      const actual = await importOriginal<typeof import("@/properties/config/propertiesNavigation")>();
      const pinned = actual.PROPERTIES_NAVIGATION.filter((entry) => entry.navigation === "pinned").reverse();
      const others = actual.PROPERTIES_NAVIGATION.filter((entry) => entry.navigation !== "pinned");
      return { ...actual, PROPERTIES_NAVIGATION: [...pinned, ...others] };
    });
    window.localStorage.clear();
    const reordered = await renderSidebarIcons();
    // The reversed manifest really reached the sidebar, yet every link kept its icon.
    expect(reordered.order).toEqual(Object.keys(expectedIcon).reverse());
    expect(reordered.icons).toEqual(expectedIcon);
  });
});
