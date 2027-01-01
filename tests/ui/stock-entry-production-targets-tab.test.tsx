/**
 * Where Production Targets and Attendance live, rendered: Bale Stock Entry
 * hosts Production Targets as a tab (opened directly by
 * ?tab=production-targets, as the Production Bonuses back link does) and no
 * longer has an Attendance Register tab; Attendance sits under Payroll &
 * Benefits in the Workers hub.
 */
import React from "react";
import { cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { renderWithProviders } from "./helpers";
import { FACTORY_MY_ACCESS_URL, factoryFullAccess, pageState, resetPageState, stubFetchRoutes } from "./pageMocks";

vi.mock("wouter", async () => (await import("./pageMocks")).wouterMock);
vi.mock("@/contexts/AppModeContext", async () => (await import("./pageMocks")).appModeMock);
vi.mock("@/contexts/CompanyContext", async () => (await import("./pageMocks")).companyMock);
vi.mock("@/contexts/CurrencyContext", async () => (await import("./pageMocks")).currencyMock);
vi.mock("@/contexts/DateFormatContext", async () => (await import("./pageMocks")).dateFormatMock);
vi.mock("@/contexts/ConnectivityContext", async () => (await import("./pageMocks")).connectivityMock);
vi.mock("@/contexts/LocationContext", async () => (await import("./pageMocks")).locationContextMock);
vi.mock("@/contexts/CursorNavContext", async () => (await import("./pageMocks")).cursorNavMock);
vi.mock("@/pages/factory/bale-stock-entry/FactoryProductionTargets", () => ({
  default: () => <div data-testid="production-targets-page" />,
}));
vi.mock("@/pages/factory/workers-hub/FactoryAttendance", () => ({
  default: () => <div data-testid="attendance-page" />,
}));

beforeEach(() => {
  resetPageState();
  pageState.appMode = "factory";
  pageState.companyType = "factory";
  stubFetchRoutes();
});
afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
});

const fullAccess = () => [[[FACTORY_MY_ACCESS_URL, 1], factoryFullAccess()]] as Array<[unknown[], unknown]>;

describe("Production Targets and Attendance placement", () => {
  it("opens Production Targets inside Bale Stock Entry from the tab link, with no Attendance Register tab", async () => {
    window.history.replaceState(null, "", "/factory/stock-entry?tab=production-targets");
    const { default: BaleStockEntry } = await import("@/pages/factory/bale-stock-entry/BaleStockEntry");
    renderWithProviders(<BaleStockEntry />, { seedQueries: fullAccess() });

    const tab = await screen.findByTestId("tab-production-targets");
    expect(tab).toHaveAttribute("aria-selected", "true");
    expect(screen.getByTestId("production-targets-page")).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: /attendance register/i })).not.toBeInTheDocument();
  });

  it("opens the stock entry history from the entry tab", async () => {
    window.history.replaceState(null, "", "/factory/stock-entry?tab=entry");
    const user = userEvent.setup();
    const { default: BaleStockEntry } = await import("@/pages/factory/bale-stock-entry/BaleStockEntry");
    renderWithProviders(<BaleStockEntry />, { seedQueries: fullAccess() });

    await user.click(await screen.findByTestId("button-stock-entry-history"));
    await waitFor(() => expect(screen.queryByTestId("button-stock-entry-history")).not.toBeInTheDocument());
    expect(window.location.search).toContain("tab=history");
  });

  it("keeps Attendance in the Workers hub of Payroll & Benefits", async () => {
    const user = userEvent.setup();
    const { default: FactoryPayrollHub } = await import("@/pages/factory/payroll-hub/FactoryPayrollHub");
    renderWithProviders(<FactoryPayrollHub />, { seedQueries: fullAccess() });

    await user.click(await screen.findByRole("tab", { name: /attendance/i }));
    expect(await screen.findByTestId("attendance-page")).toBeInTheDocument();
  });
});
