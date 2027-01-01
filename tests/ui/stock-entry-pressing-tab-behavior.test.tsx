/**
 * Pressing inside Factory Stock Entry, rendered: the Pressing Machines tab
 * follows its Factory tab permission and mounts the scanner only while it is
 * the selected tab; a worker whose only Stock Entry
 * section is pressing lands straight on the scanner with no other tabs.
 */
import React from "react";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ pressingActive: [] as boolean[] }));

vi.mock("@/contexts/CompanyContext", async () => (await import("./pageMocks")).companyMock);
vi.mock("@/contexts/ApplicationLanguageContext", () => ({
  useApplicationLanguage: () => ({ language: "en", t: (text: string) => text }),
  useOptionalApplicationLanguage: () => ({ language: "en", t: (text: string) => text }),
}));
vi.mock("@/pages/factory/bale-stock-entry/PressingMachineManagement", () => ({
  default: ({ active }: { active: boolean }) => {
    h.pressingActive.push(active);
    return <div data-testid="pressing-scanner" data-active={String(active)} />;
  },
}));
vi.mock("@/pages/factory/bale-stock-entry/StockEntryTab", () => ({
  StockEntryTab: ({ onOpenHistory }: { onOpenHistory: () => void }) => (
    <button data-testid="entry" onClick={onOpenHistory} />
  ),
}));
vi.mock("@/pages/factory/bale-stock-entry/DailyStockSummary", () => ({ DailyStockSummary: () => null }));
vi.mock("@/pages/stockentryhistory/StockEntryHistory", () => ({ default: () => <div data-testid="history" /> }));
vi.mock("@/pages/factory/bale-stock-entry/GroundScan", () => ({ default: () => null }));
vi.mock("@/pages/factory/bale-stock-entry/DailyScan", () => ({ default: () => null }));
vi.mock("@/pages/factory/bale-stock-entry/FactoryProductionTargets", () => ({ default: () => null }));
vi.mock("@/components/LabelPrintSettings", () => ({ LabelPrintSettings: () => null }));

import BaleStockEntry from "@/pages/factory/bale-stock-entry/BaleStockEntry";

const ALL_STOCK_ENTRY_TABS = [
  "hide_tab_stockentry_entry",
  "hide_tab_stockentry_history",
  "hide_tab_stockentry_ground_scan",
  "hide_tab_stockentry_daily_scan",
  "hide_tab_stockentry_production_targets",
];

function mount(role: string, hiddenCostFields: string[]) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity, queryFn: async () => ({}) } },
  });
  client.setQueryData(["/api/auth/me"], { id: "u1", role, currentRole: role });
  const access = {
    fullAccess: false,
    pageKeys: ["factory/stock-entry"],
    hasErpAccess: true,
    hasFactoryAccess: true,
    hiddenCostFields,
    hideAllCosts: false,
    companyId: 1,
    companyName: "Factory",
  };
  client.setQueryData(["/api/factory/my-access", 1], access);
  client.setQueryData(["/api/factory/my-access"], access);
  client.setQueryData(["/api/factory/settings", 1], {});
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) }))
  );
  return render(
    <QueryClientProvider client={client}>
      <BaleStockEntry />
    </QueryClientProvider>
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
  h.pressingActive.length = 0;
});

describe("Pressing in Factory Stock Entry", () => {
  it("mounts the scanner only while its tab is selected", async () => {
    const user = userEvent.setup();
    mount("Admin", []);
    const tab = await screen.findByTestId("tab-pressing-machines");
    expect(screen.queryByTestId("pressing-scanner")).not.toBeInTheDocument();

    await user.click(tab);
    await waitFor(() => expect(screen.getByTestId("pressing-scanner")).toHaveAttribute("data-active", "true"));
    // Another tab takes the scanner (and its camera) off the page.
    await user.click(screen.getByTestId("tab-ground-scan"));
    await waitFor(() => expect(screen.queryByTestId("pressing-scanner")).not.toBeInTheDocument());
  });

  it("opens the history from the entry section and keeps it in the address", async () => {
    const user = userEvent.setup();
    mount("Admin", []);
    await user.click(await screen.findByTestId("entry"));
    expect(await screen.findByTestId("history")).toBeInTheDocument();
    expect(window.location.search).toBe("?tab=history");
  });

  it("hides the tab from users without the Pressing Machines permission", async () => {
    mount("Manager", ["hide_tab_stockentry_pressing_machines"]);
    expect(await screen.findByTestId("tab-ground-scan")).toBeInTheDocument();
    expect(screen.queryByTestId("tab-pressing-machines")).not.toBeInTheDocument();
  });

  it("opens a pressing-only worker straight on the active scanner, with no other tabs", async () => {
    mount("Worker", ALL_STOCK_ENTRY_TABS);
    expect(await screen.findByTestId("pressing-scanner")).toHaveAttribute("data-active", "true");
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    expect(screen.queryByTestId("entry")).not.toBeInTheDocument();
  });

  it("still shows Admin the full Stock Entry even with only pressing granted", async () => {
    mount("Admin", ALL_STOCK_ENTRY_TABS);
    expect(await screen.findByTestId("tab-pressing-machines")).toBeInTheDocument();
    expect(screen.getByRole("tablist")).toBeInTheDocument();
  });
});
