import React from "react";
import { fireEvent, screen } from "@testing-library/react";
import { renderWithProviders } from "./helpers";
import { factoryFullAccess, pageState, resetPageState, stubFetchRoutes } from "./pageMocks";
import FactoryInvoicing from "@/pages/factory/FactoryInvoicing";
import FactoryLoadingsHub from "@/pages/factory/FactoryLoadingsHub";
import FactoryPendingLoadings from "@/pages/factory/pendingloadings/FactoryPendingLoadings";

vi.mock("wouter", async () => (await import("./pageMocks")).wouterMock);
vi.mock("@/contexts/AppModeContext", async () => (await import("./pageMocks")).appModeMock);
vi.mock("@/contexts/CompanyContext", async () => (await import("./pageMocks")).companyMock);
vi.mock("@/contexts/CurrencyContext", async () => (await import("./pageMocks")).currencyMock);
vi.mock("@/contexts/DateFormatContext", async () => (await import("./pageMocks")).dateFormatMock);
vi.mock("@/contexts/ConnectivityContext", async () => (await import("./pageMocks")).connectivityMock);
vi.mock("@/contexts/LocationContext", async () => (await import("./pageMocks")).locationContextMock);
vi.mock("@/contexts/CursorNavContext", async () => (await import("./pageMocks")).cursorNavMock);
vi.mock("@/pages/factory/factorycontainerloadingscan/FactoryContainerLoadingScan", () => ({
  default: () => <div data-testid="loading-scan-stub" />,
}));

const pendingOrder = {
  id: 42,
  customerId: 7,
  customerName: "Pending customer",
  orderDate: "2026-11-30",
  totalQtyBales: 12,
  totalWeightKg: "1200",
  proformaIdUsed: null,
  proformaName: null,
  locationId: 1,
  loadingStartedAt: "2026-11-30T08:00:00Z",
  status: "LOADING",
  containerNotes: null,
};

beforeEach(() => {
  resetPageState();
  pageState.companyType = "factory";
  pageState.appMode = "factory";
  stubFetchRoutes({ "/api/factory/customer-orders?status=LOADING": [pendingOrder] });
});

afterEach(() => {
  window.history.replaceState({}, "", "/");
});

describe("unified Factory loading tab", () => {
  it.each(["loadings", "pending"])("opens the pending list for ?tab=%s", async (tab) => {
    window.history.replaceState({}, "", "/factory/invoicing?tab=" + tab);
    renderWithProviders(<FactoryInvoicing />);
    expect(await screen.findByTestId("tab-loadings")).toHaveTextContent("Loading");
    expect(screen.queryByTestId("tab-pending")).not.toBeInTheDocument();
    expect(await screen.findByTestId("button-resume-42")).toBeInTheDocument();
    expect(screen.queryByTestId("loading-scan-stub")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Create New Loading" }));
    expect(pageState.navigate).toHaveBeenCalledWith("/factory/sales/loading/new");
  });

  it("also uses one loading tab on the standalone hub", async () => {
    window.history.replaceState({}, "", "/factory/sales/loadings");
    renderWithProviders(<FactoryLoadingsHub />);
    expect(await screen.findByTestId("tab-container-loadings")).toHaveTextContent("Loading");
    expect(screen.queryByTestId("tab-pending-loadings")).not.toBeInTheDocument();
    expect(await screen.findByTestId("button-resume-42")).toBeInTheDocument();
  });

  it("keeps the scanner available when the pending list is explicitly disabled", async () => {
    stubFetchRoutes({ "/api/factory/settings": { loadingsTabPendingEnabled: false } });
    window.history.replaceState({}, "", "/factory/invoicing?tab=loadings");
    renderWithProviders(<FactoryInvoicing />);
    expect(await screen.findByTestId("loading-scan-stub")).toBeInTheDocument();
    expect(screen.queryByTestId("input-pending-loadings-search")).not.toBeInTheDocument();
  });

  it("does not expose the unified tab if loading is hidden", async () => {
    stubFetchRoutes({
      "/api/factory/my-access": { ...factoryFullAccess(), hiddenCostFields: ["hide_invoicing_loadings_tab"] },
    });
    window.history.replaceState({}, "", "/factory/invoicing?tab=loadings");
    renderWithProviders(<FactoryInvoicing />);
    expect(await screen.findByTestId("tab-proformas")).toBeInTheDocument();
    expect(screen.queryByTestId("tab-loadings")).not.toBeInTheDocument();
    expect(screen.queryByTestId("button-start-new")).not.toBeInTheDocument();
    expect(screen.queryByTestId("loading-scan-stub")).not.toBeInTheDocument();
  });

  it("keeps the new action visible even with no pending orders", async () => {
    stubFetchRoutes();
    renderWithProviders(<FactoryPendingLoadings />);
    expect(await screen.findByTestId("text-no-loads")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create New Loading" })).toBeInTheDocument();
  });

  it("hides the new action when the parent denies scanner access", async () => {
    renderWithProviders(<FactoryPendingLoadings allowNewLoading={false} />);
    expect(await screen.findByTestId("button-resume-42")).toBeInTheDocument();
    expect(screen.queryByTestId("button-start-new")).not.toBeInTheDocument();
  });
});
