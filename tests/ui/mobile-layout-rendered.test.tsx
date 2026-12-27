/**
 * Mobile layouts, checked on the rendered pages: jsdom applies no CSS, so the
 * contract is the responsive classes and phone alternatives the real pages
 * render (Tailwind turns those classes into the phone/desktop behaviour).
 * Pages mount through the shared page harness with seeded API data; a few
 * row-level components render directly with rows.
 *
 *  - Factory floor: Raw Stock and Mix Batches have phone card lists beside
 *    desktop tables, row actions stay visible to touch, scanners stack on
 *    phones, image actions are visible on touch, and wide strips scroll.
 *  - ERP operations: hubs scroll their tab rows, container rows and filters
 *    stack on phones, and data pages keep phone alternatives on landscape
 *    phones (the phone-land variant).
 *  - Critical master/detail flows: Agents, Account Groups and Chat stack below
 *    md with bounded master panes.
 */
import { defined } from "@shared/defined";
import React from "react";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Container } from "@shared/schema";
import { renderWithProviders } from "./helpers";
import { pageState, resetPageState, stubSeededFetch } from "./pageMocks";

vi.mock("wouter", async () => (await import("./pageMocks")).wouterMock);
vi.mock("@/contexts/AppModeContext", async () => (await import("./pageMocks")).appModeMock);
vi.mock("@/contexts/CompanyContext", async () => (await import("./pageMocks")).companyMock);
vi.mock("@/contexts/CurrencyContext", async () => (await import("./pageMocks")).currencyMock);
vi.mock("@/contexts/DateFormatContext", async () => (await import("./pageMocks")).dateFormatMock);
vi.mock("@/contexts/ConnectivityContext", async () => (await import("./pageMocks")).connectivityMock);
vi.mock("@/contexts/LocationContext", async () => (await import("./pageMocks")).locationContextMock);
vi.mock("@/contexts/CursorNavContext", async () => (await import("./pageMocks")).cursorNavMock);

beforeEach(() => resetPageState());
afterEach(() => cleanup());

/** Every class in `classes` is on the element. */
function expectClasses(element: Element | null | undefined, classes: string) {
  expect(element, classes).toBeTruthy();
  const actual = new Set((element as Element).getAttribute("class")?.split(/\s+/) ?? []);
  expect(
    classes.split(/\s+/).filter((name) => !actual.has(name)),
    `${classes} on ${actual.size} classes`
  ).toEqual([]);
}

/** Some rendered element carries all of `classes`. */
function expectSomeElement(classes: string) {
  const wanted = classes.split(/\s+/);
  const match = [...document.querySelectorAll("[class]")].find((element) => {
    const actual = new Set(defined(element.getAttribute("class"), "element.getAttribute('class')").split(/\s+/));
    return wanted.every((name) => actual.has(name));
  });
  expect(match, classes).toBeTruthy();
  return match as HTMLElement;
}

async function mountPage(load: () => Promise<Record<string, unknown>>, name: string, factory = false, overrides = {}) {
  if (factory) {
    pageState.companyType = "factory";
    pageState.appMode = "factory";
  }
  stubSeededFetch(overrides);
  const module = await load();
  const Component = (module.default ?? module[name]) as React.ComponentType;
  renderWithProviders(<Component />);
  await act(async () => new Promise((resolve) => setTimeout(resolve, 300)));
}

describe("Factory floor on phones", () => {
  it("shows Raw Stock and Mix Batches as phone cards beside the desktop tables", async () => {
    await mountPage(() => import("@/pages/factory/FactoryRawMaterialsHub"), "FactoryRawMaterialsHub", true);
    expectClasses(screen.getByTestId("raw-stock-mobile-list"), "space-y-3 md:hidden");
    expectClasses(screen.getByTestId("mix-batch-mobile-list"), "space-y-3 md:hidden");
    expectSomeElement("hidden overflow-x-auto md:block phone-land:hidden");
    expect(screen.getByTestId("input-mix-batch-date")).toBeInTheDocument();
  });

  it("gives each raw-stock row phone actions and touch-visible desktop actions", async () => {
    const { RawStockTable } = await import("@/pages/factory/production-raw-stock/RawStockTable");
    const row = {
      supplierName: "Supplier A",
      supplierId: 5,
      categoryId: null,
      categoryName: null,
      receivedKg: "100",
      usedKg: "10",
      remainingKg: "90",
      freeKg: "90",
      costPerKg: "1.5",
      valueRemaining: "135",
      valueRemainingUsd: "135",
      lastOffloaded: "2026-11-01",
    };
    renderWithProviders(
      <RawStockTable rawStock={[row]} onAdjust={vi.fn()} onDeduct={vi.fn()} onAddToBatch={vi.fn()} />
    );
    for (const id of ["button-adjust-mobile-5", "button-deduct-mobile-5", "button-batch-mobile-5"]) {
      expect(screen.getByTestId(id)).toBeInTheDocument();
    }
    const desktop = screen.getByTestId("button-adjust-5");
    // Hover-revealed on desktop, always visible to touch and keyboard focus.
    expectClasses(
      desktop.closest('[class*="group-hover:opacity-100"]'),
      "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 touch:opacity-100"
    );
    expect(screen.getByTestId("button-deduct-5")).toBeInTheDocument();
    expect(screen.getByTestId("button-batch-5")).toBeInTheDocument();
  });

  it("stacks the loading scanner and keeps wide strips scrollable", async () => {
    await mountPage(
      () => import("@/pages/factory/factorycontainerloadingscan/FactoryContainerLoadingScan"),
      "FactoryContainerLoadingScan",
      true
    );
    expect(screen.getByTestId("factory-container-loading-page")).toBeInTheDocument();
    expectSomeElement("flex min-h-0 min-w-0 flex-1 flex-col gap-4 xl:flex-row");
    cleanup();

    await mountPage(
      () => import("@/pages/factory/factorybalerelabeling/FactoryBaleRelabeling"),
      "FactoryBaleRelabeling",
      true
    );
    expectClasses(screen.getByTestId("relabeling-progress-strip"), "overflow-x-auto");
    cleanup();

    await mountPage(() => import("@/pages/factory/factoryimport/FactoryImport"), "FactoryImport", true);
    // The shared tab bar folds tabs that do not fit behind "More" (ui-tabs.css, #3769).
    expect(screen.getByTestId("factory-import-tabs")).toHaveAttribute("data-responsive-tabs", "true");
    expectClasses(screen.getByTestId("factory-import-tabs"), "ui-tabs-list");
    cleanup();

    await mountPage(() => import("@/pages/factory/bale-tracking/FactoryBaleTracking"), "FactoryBaleTracking", true);
    expectSomeElement("flex flex-col gap-2 min-[420px]:flex-row");
  });

  it("keeps product image actions visible on touch and hover-driven on desktop", async () => {
    await mountPage(() => import("@/pages/factory/BaleProductImages"), "BaleProductImages", true);
    fireEvent.click(screen.getByTestId("button-product-1"));
    await act(async () => new Promise((resolve) => setTimeout(resolve, 300)));
    expectSomeElement("min-[360px]:grid-cols-2");
  });
});

describe("ERP operations on phones", () => {
  it.each([
    ["InventoryHub", () => import("@/pages/InventoryHub")],
    ["StockHub", () => import("@/pages/StockHub")],
    ["SalesToolsHub", () => import("@/pages/sales-tools-hub/SalesToolsHub")],
    ["PartiesHub", () => import("@/pages/parties-hub/PartiesHub")],
  ])("%s uses the shared responsive tab bar", async (name, load) => {
    await mountPage(load, name);
    // Tabs that do not fit fold into the shared "More" menu instead of a scrolling row (#3769).
    const row = document.querySelector('.ui-tabs-list[data-responsive-tabs="true"]');
    expect(row, name).toBeTruthy();
    const tabs = defined(row, "row").querySelectorAll('[role="tab"]');
    expect(tabs.length).toBeGreaterThan(1);
    for (const tab of tabs) expectClasses(tab, "ui-tab");
  });

  it("stacks container rows and filters on phones without hiding touch actions", async () => {
    const { ActiveContainersTable } = await import("@/pages/containers/ActiveContainersTable");
    const { ContainerFilters } = await import("@/pages/containers/ContainerFilters");
    const container = {
      id: 1,
      containerNumber: "MSCU1234567",
      supplierId: 2,
      status: "OTW",
    } as Container;
    renderWithProviders(
      <>
        <ContainerFilters
          searchTerm=""
          onSearchChange={vi.fn()}
          statusFilter="all"
          onStatusChange={vi.fn()}
          supplierFilter={[]}
          onSupplierFilterChange={vi.fn()}
          suppliers={[]}
          getSupplierName={() => "Supplier"}
          onClearFilters={vi.fn()}
        />
        <ActiveContainersTable
          containers={[container]}
          allContainers={[container]}
          hideContainerCosts={false}
          formatDisplayDate={String}
          formatAmount={String}
          editingNumberId={null}
          editingNumberValue=""
          onEditNumberStart={vi.fn()}
          onEditNumberChange={vi.fn()}
          onEditNumberSave={vi.fn()}
          onEditNumberCancel={vi.fn()}
          isEditNumberPending={false}
          getSupplierName={() => "Supplier"}
        />
      </>
    );
    expectSomeElement("flex flex-col gap-3 hover-elevate sm:flex-row");
    expectSomeElement("erp-mobile-touch-target opacity-0 group-hover:opacity-100 touch:opacity-100");
    expectSomeElement("w-full min-w-0 sm:flex-1 sm:min-w-[200px]");
    expectSomeElement("overflow-x-auto");
  });

  it("stacks the All Daybook filter selects and search on phones", async () => {
    await mountPage(() => import("@/pages/transactionjournal/TransactionJournal"), "TransactionJournal", false, {
      "/api/global/transactions/voucher-types": () => [],
      "/api/global/transactions": () => ({ vouchers: [], companies: [], total: 0, totals: {} }),
    });
    for (const id of ["voucher-type-tj", "currency-tj", "status-tj"]) {
      const select = document.getElementById(id);
      expectClasses(select, "w-full");
      expect(defined(select, "select").getAttribute("class")).toMatch(/(^|\s)sm:w-\[\d+px\](\s|$)/);
    }
    expectSomeElement("flex flex-col gap-2 sm:flex-row");
  });

  it.each([
    ["StockItems", () => import("@/pages/stock-hub/StockItems")],
    ["StockQuery", () => import("@/pages/StockQuery")],
    ["OptionalVouchers", () => import("@/pages/optional-vouchers/OptionalVouchers")],
  ])("%s keeps its phone view on landscape phones", async (name, load) => {
    await mountPage(load, name);
    expectSomeElement("md:hidden phone-land:block");
    expectSomeElement("hidden md:block phone-land:hidden");
  });
});

describe("critical master/detail flows on phones", () => {
  it("stacks the Agents panes below md and keeps the fixed master pane on desktop", async () => {
    await mountPage(() => import("@/pages/agents/Agents"), "Agents");
    expectClasses(
      screen.getByTestId("agent-list-panel"),
      "flex h-full w-80 shrink-0 flex-col overflow-hidden max-md:max-h-[min(42dvh,22rem)] max-md:w-full max-md:flex-none"
    );
    // The page grows with its content on phones, and the list sits above the ledger below the page header.
    expectSomeElement("flex h-full max-md:h-auto max-md:min-h-full");
    expectClasses(
      screen.getByTestId("agent-list-panel").parentElement?.parentElement as HTMLElement,
      "flex max-md:flex-col"
    );
  });

  it("stacks Account Groups below md with a bounded group list", async () => {
    await mountPage(() => import("@/pages/account-groups/AccountGroups"), "AccountGroups");
    fireEvent.click(screen.getByTestId("button-mode-ledger-groups"));
    await act(async () => new Promise((resolve) => setTimeout(resolve, 300)));
    const split = expectSomeElement("max-md:h-auto max-md:flex-col");
    expectClasses(split.children[0], "max-md:w-full max-md:max-h-[min(44dvh,24rem)] max-md:flex-none max-md:border-b");
    expectClasses(split.children[1], "max-md:p-3");
    expect(screen.getByTestId("button-create-group")).toBeInTheDocument();
  });

  it("keeps the Chat thread internally scrollable below md with a bounded conversation list", async () => {
    await mountPage(() => import("@/pages/chat/Chat"), "Chat");
    // Below the page header, the list stacks above the thread and both share the remaining height.
    const panels = screen.getByTestId("chat-page");
    expectClasses(panels, "flex min-h-0 flex-1 max-md:flex-col");
    expectClasses(
      panels.parentElement as HTMLElement,
      "flex-col max-md:h-[calc(var(--app-viewport-height)-7rem)] max-md:max-h-[calc(var(--app-viewport-height)-7rem)] max-md:min-h-0 max-md:overflow-hidden"
    );
    expectSomeElement("w-64 shrink-0 max-md:w-full max-md:max-h-[min(36dvh,20rem)] max-md:flex-none");
    expectSomeElement("flex-1 max-md:min-h-0 max-md:overflow-hidden");
  });
});
