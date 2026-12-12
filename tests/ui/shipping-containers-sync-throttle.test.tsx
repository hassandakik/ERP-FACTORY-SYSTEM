/**
 * The Factory shipping-containers board syncs its backing rows once per
 * company per five minutes, shared across tabs through localStorage, and has
 * no carrier-tracking refresh loop or "track all" request.
 */
import React from "react";
import { screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "./helpers";
import { pageState, resetPageState, stubFetchRoutes } from "./pageMocks";

vi.mock("wouter", async () => (await import("./pageMocks")).wouterMock);
vi.mock("@/contexts/AppModeContext", async () => (await import("./pageMocks")).appModeMock);
vi.mock("@/contexts/CompanyContext", async () => (await import("./pageMocks")).companyMock);
vi.mock("@/contexts/CurrencyContext", async () => (await import("./pageMocks")).currencyMock);
vi.mock("@/contexts/DateFormatContext", async () => (await import("./pageMocks")).dateFormatMock);
vi.mock("@/contexts/ConnectivityContext", async () => (await import("./pageMocks")).connectivityMock);
vi.mock("@/contexts/LocationContext", async () => (await import("./pageMocks")).locationContextMock);
vi.mock("@/contexts/CursorNavContext", async () => (await import("./pageMocks")).cursorNavMock);

const SYNC = "/api/factory/shipping-container-rows/sync";

async function mountBoard() {
  const fetchMock = stubFetchRoutes();
  const { default: FactoryShippingContainers } = await import("@/pages/factory/dailyproductionreport/FactoryShippingContainers");
  const view = renderWithProviders(<FactoryShippingContainers />, {
    seedQueries: [[["/api/auth/me"], { id: "u1", currentCompanyId: 1, role: "Admin" }]],
  });
  await waitFor(() => expect(fetchMock).toHaveBeenCalled());
  await new Promise((resolve) => setTimeout(resolve, 20));
  const urls = () => fetchMock.mock.calls.map(([url]) => String(url));
  return { view, urls };
}

describe("Factory shipping containers board", () => {
  beforeEach(() => {
    resetPageState();
    pageState.companyType = "factory";
    pageState.appMode = "factory";
    localStorage.clear();
  });

  it("syncs once, then skips the sync for five minutes in every tab of the company", async () => {
    const first = await mountBoard();
    await waitFor(() => expect(first.urls().filter((url) => url.startsWith(SYNC))).toHaveLength(1));
    expect(Number(localStorage.getItem("factory-shipping-containers:last-sync:1"))).toBeGreaterThan(0);
    first.view.unmount();

    const second = await mountBoard();
    expect(second.urls().filter((url) => url.startsWith(SYNC))).toHaveLength(0);
    second.view.unmount();

    localStorage.setItem("factory-shipping-containers:last-sync:1", String(Date.now() - 5 * 60_000 - 1));
    const third = await mountBoard();
    await waitFor(() => expect(third.urls().filter((url) => url.startsWith(SYNC))).toHaveLength(1));
  });

  it("never asks the carrier tracker to refresh every container", async () => {
    const { urls } = await mountBoard();
    expect(screen.queryByTestId("button-track-all-eta")).not.toBeInTheDocument();
    expect(urls().some((url) => url.includes("/api/factory/shipping-containers/track-now"))).toBe(false);
  });
});
