/**
 * Properties first-route JavaScript budget, observed by when modules are
 * actually imported (each stubbed module records its first load):
 *  - the Properties shell does not load the command palette until search is
 *    opened, and never preloads the Agent Ledger;
 *  - Properties routes load the Rentals hub only when Rentals is opened;
 *  - the Rentals and Stock hubs load only the selected tab, behind a local
 *    loading state;
 *  - pinned sidebar links navigate client-side (no document reload).
 */
import React from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Home } from "lucide-react";

const loaded = vi.hoisted(() => new Set<string>());
const panel = vi.hoisted(
  () => (name: string) =>
    function Panel() {
      return <div data-testid={`panel-${name}`} />;
    }
);

vi.mock("@/contexts/ApplicationLanguageContext", () => ({
  useApplicationLanguage: () => ({ language: "en", t: (key: string) => key }),
  useOptionalApplicationLanguage: () => null,
}));
const company = vi.hoisted(() => ({
  selectedCompany: { id: 4, name: "Properties Co", companyType: "properties", role: "Admin" },
}));
vi.mock("@/contexts/CompanyContext", () => ({ useCompany: () => company, useOptionalCompany: () => company }));
vi.mock("@/components/AppTopBar", () => ({
  AppTopBar: ({ onSearchOpen }: { onSearchOpen?: () => void }) => (
    <header>
      <button type="button" onClick={onSearchOpen}>
        Open search
      </button>
    </header>
  ),
}));
vi.mock("@/components/PropertiesSidebar", () => ({ PropertiesSidebar: () => <nav /> }));
vi.mock("@/components/OfflineBanner", () => ({ OfflineBanner: () => null }));
vi.mock("@/app/PropertiesRoutes", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/app/PropertiesRoutes")>();
  return { ...actual, PropertiesRoutes: () => <div data-testid="routes" /> };
});
vi.mock("@/components/CommandPalette", () => {
  loaded.add("CommandPalette");
  return { CommandPalette: () => <div data-testid="command-palette" /> };
});
vi.mock("@/pages/agents/Agents", () => {
  loaded.add("Agents");
  return { default: panel("Agents") };
});
vi.mock("@/pages/properties/PropertiesRentalsHub", async (importOriginal) => {
  loaded.add("PropertiesRentalsHub");
  return importOriginal();
});
// PropertiesAccounts is only the page the Rentals test starts from; rendering the
// real one would need its date-format and company providers, and whether its
// lazy chunk resolved before the test navigates away depends on machine load.
for (const name of [
  "PropertiesAccounts",
  "PropertiesRentalWarehouses",
  "PropertiesRentalShops",
  "PropertiesRentalPayments",
]) {
  vi.doMock(`@/pages/properties/${name}`, () => {
    loaded.add(name);
    return { default: panel(name) };
  });
}
for (const [name, modulePath] of [
  ["StockItems", "@/pages/stock-hub/StockItems"],
  ["StockQuery", "@/pages/StockQuery"],
  ["OffloadItemSearch", "@/pages/stock-hub/OffloadItemSearch"],
  ["StockOTW", "@/pages/stockotw/StockOTW"],
]) {
  vi.doMock(modulePath, () => {
    loaded.add(name);
    return { default: panel(name) };
  });
}

function client() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false, queryFn: () => new Promise(() => undefined) } },
  });
}

function mount(element: React.ReactElement, path = "/properties/daybook") {
  const memory = memoryLocation({ path, record: true });
  const view = render(
    <QueryClientProvider client={client()}>
      <Router hook={memory.hook} searchHook={memory.searchHook}>
        {element}
      </Router>
    </QueryClientProvider>
  );
  return { ...view, memory };
}

const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 30)));

beforeEach(() => {
  loaded.clear();
  vi.resetModules();
  window.history.replaceState({}, "", "/");
});
afterEach(() => cleanup());

describe("Properties code splitting", () => {
  it("loads the command palette only when search opens and never preloads the Agent Ledger", async () => {
    const { PropertiesShell } = await import("@/app/PropertiesShell");
    mount(
      <PropertiesShell
        user={{ id: "u1", username: "rania", role: "Admin" }}
        currentLocation="/properties/daybook"
        handleLogout={vi.fn()}
        leaveConfirmDialog={null}
      />
    );
    expect(await screen.findByTestId("routes")).toBeInTheDocument();
    await settle();
    expect(loaded.has("CommandPalette")).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Open search" }));
    expect(await screen.findByTestId("command-palette")).toBeInTheDocument();
    expect(loaded.has("CommandPalette")).toBe(true);
    expect(loaded.has("Agents")).toBe(false);
  });

  it("loads the Rentals hub, and only its selected tab, when Rentals is opened", async () => {
    vi.doUnmock("@/app/PropertiesRoutes");
    const { PropertiesRoutes } = await import("@/app/PropertiesRoutes");
    const user = { id: "u1", username: "rania", role: "Admin" } as never;
    const { memory } = mount(<PropertiesRoutes user={user} />, "/properties/accounts");
    await settle();
    expect(loaded.has("PropertiesRentalsHub")).toBe(false);

    window.history.replaceState({}, "", "/properties/rentals");
    act(() => memory.navigate("/properties/rentals"));
    expect(await screen.findByTestId("panel-PropertiesRentalWarehouses", {}, { timeout: 8000 })).toBeInTheDocument();
    expect(loaded.has("PropertiesRentalsHub")).toBe(true);
    expect(loaded.has("PropertiesRentalShops")).toBe(false);
    expect(loaded.has("PropertiesRentalPayments")).toBe(false);

    fireEvent.mouseDown(screen.getByRole("tab", { name: "Shops" }));
    act(() => screen.getByRole("tab", { name: "Shops" }).click());
    expect(await screen.findByTestId("panel-PropertiesRentalShops")).toBeInTheDocument();
    expect(loaded.has("PropertiesRentalPayments")).toBe(false);
  });

  it("loads only the active Stock tab", async () => {
    const { default: StockHub } = await import("@/pages/StockHub");
    window.history.replaceState({}, "", "/stock?tab=query");
    mount(<StockHub />, "/stock");
    expect(await screen.findByTestId("panel-StockQuery")).toBeInTheDocument();
    expect([...loaded].filter((name) => name.startsWith("Stock") || name === "OffloadItemSearch")).toEqual([
      "StockQuery",
    ]);

    act(() => screen.getByTestId("tab-stock-otw").click());
    fireEvent.mouseDown(screen.getByTestId("tab-stock-otw"));
    expect(await screen.findByTestId("panel-StockOTW")).toBeInTheDocument();
    expect(loaded.has("StockItems")).toBe(false);
  });

  it("navigates pinned sidebar links client-side", async () => {
    const { PinnedNavList } = await import("@/components/sidebar/sidebarPrimitives");
    const { memory } = mount(
      <PinnedNavList
        items={[{ title: "Rentals", url: "/properties/rentals", icon: Home }] as never}
        color="#000"
        onReorder={vi.fn()}
        testIdFor={() => "nav-rentals"}
      />
    );
    const link = screen.getByTestId("nav-rentals");
    expect(link).toHaveAttribute("href", "/properties/rentals");
    const event = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
    link.dispatchEvent(event);
    // The router handled it: the browser's own navigation was prevented.
    expect(event.defaultPrevented).toBe(true);
    expect(memory.history.at(-1)).toBe("/properties/rentals");
  });
});
