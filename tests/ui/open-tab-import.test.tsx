/**
 * Hub pages load the tab the address opens together with the hub itself, so a
 * remote user waits for one trip instead of two. Only code moves earlier: what a
 * user may see is still decided by the hub.
 */
import React from "react";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { importWithOpenTab } from "@/lib/openTabImport";
import { stockHubTabImports } from "@/pages/stock-hub/stockHubTabImports";
import { partiesHubTabImports } from "@/pages/parties-hub/partiesHubTabImports";
import { trackingHubTabImports } from "@/pages/hub/trackingHubTabImports";
import { salesToolsHubTabImports } from "@/pages/sales-tools-hub/salesToolsHubTabImports";
import { payrollHubSectionImports } from "@/pages/factory/payroll-hub/payrollHubSectionImports";
import { employeesHubTabImports } from "@/pages/factory/payroll-hub/employeesHubTabImports";
import { LegacyVoucherEditRedirect } from "@/lazyPages";
import { Route, Router } from "wouter";
import { QueryClientProvider } from "@tanstack/react-query";
import { memoryLocation } from "wouter/memory-location";
import { queryClient } from "@/lib/queryClient";

function hub(defaultTab?: string) {
  const imports = {
    items: vi.fn(() => Promise.resolve("items")),
    query: vi.fn(() => Promise.reject(new Error("dropped connection"))),
  };
  const importHub = vi.fn(() => new Promise<string>(() => undefined));
  return { imports, importHub, load: importWithOpenTab(importHub, { keys: ["section", "tab"], imports, defaultTab }) };
}

beforeEach(() => window.history.replaceState({}, "", "/stock"));

describe("importWithOpenTab", () => {
  it("starts the default tab while the hub is still on its way", () => {
    const { imports, importHub, load } = hub("items");
    void load();
    expect(importHub).toHaveBeenCalledTimes(1);
    expect(imports.items).toHaveBeenCalledTimes(1);
    expect(imports.query).not.toHaveBeenCalled();
  });

  it("starts only the tab the address names, under its current or older parameter", () => {
    window.history.replaceState({}, "", "/stock?section=items&tab=query");
    const current = hub();
    void current.load();
    expect(current.imports.items).toHaveBeenCalledTimes(1);
    expect(current.imports.query).not.toHaveBeenCalled();

    window.history.replaceState({}, "", "/stock?tab=items");
    const older = hub();
    void older.load();
    expect(older.imports.items).toHaveBeenCalledTimes(1);
  });

  it("starts nothing for an unknown tab when the default depends on the user", () => {
    window.history.replaceState({}, "", "/stock?tab=constructor");
    const { imports, load } = hub();
    void load();
    expect(imports.items).not.toHaveBeenCalled();
    expect(imports.query).not.toHaveBeenCalled();
  });

  it("keeps a failed early download away from the hub", async () => {
    window.history.replaceState({}, "", "/stock?tab=query");
    const load = importWithOpenTab(() => Promise.resolve("hub"), { keys: ["tab"], imports: hub().imports });
    await expect(load()).resolves.toBe("hub");
  });
});

describe("hub tab tables", () => {
  it("name the tabs exactly as the hubs put them in the address", () => {
    expect(Object.keys(stockHubTabImports)).toEqual(["items", "query", "offload", "otw"]);
    expect(Object.keys(partiesHubTabImports)).toEqual(["suppliers", "customers", "profit-check"]);
    expect(Object.keys(trackingHubTabImports)).toEqual(["containers-otw", "git-tracking", "transporter-statement"]);
    expect(Object.keys(salesToolsHubTabImports)).toEqual(["daybook", "transfers", "pricelist", "replacement"]);
    expect(Object.keys(payrollHubSectionImports)).toEqual(["employees", "insurance"]);
    expect(Object.keys(employeesHubTabImports)).toEqual([
      "payroll",
      "attendance",
      "advances",
      "bonuses",
      "withdrawals",
    ]);
  });
});

describe("old voucher edit links", () => {
  it("start redirecting on the first render, without a page download", () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise(() => undefined))
    );
    render(
      <QueryClientProvider client={queryClient}>
        <Router hook={memoryLocation({ path: "/vouchers/12/edit" }).hook}>
          <Route path="/vouchers/:id/edit" component={LegacyVoucherEditRedirect} />
        </Router>
      </QueryClientProvider>
    );
    expect(screen.getByTestId("legacy-voucher-edit-redirect")).toBeInTheDocument();
    vi.unstubAllGlobals();
  });
});
