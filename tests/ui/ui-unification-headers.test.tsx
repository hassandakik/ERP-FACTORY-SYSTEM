import { fireEvent, screen, waitFor } from "@testing-library/react";
import PartiesHub from "@/pages/parties-hub/PartiesHub";
import Customers from "@/pages/parties-hub/Customers";
import Suppliers from "@/pages/suppliers/Suppliers";
import FactoryPartiesHub from "@/pages/factory/FactoryPartiesHub";
import { renderWithProviders } from "./helpers";
import { factoryFullAccess, pageState, resetPageState } from "./pageMocks";
import { installFakeApi } from "./fakeApi";

vi.mock("wouter", async () => (await import("./pageMocks")).wouterMock);
vi.mock("@/contexts/AppModeContext", async () => (await import("./pageMocks")).appModeMock);
vi.mock("@/contexts/CompanyContext", async () => (await import("./pageMocks")).companyMock);
vi.mock("@/contexts/CurrencyContext", async () => (await import("./pageMocks")).currencyMock);
vi.mock("@/contexts/DateFormatContext", async () => (await import("./pageMocks")).dateFormatMock);
vi.mock("@/contexts/ConnectivityContext", async () => (await import("./pageMocks")).connectivityMock);
vi.mock("@/contexts/LocationContext", async () => (await import("./pageMocks")).locationContextMock);
vi.mock("@/contexts/CursorNavContext", async () => (await import("./pageMocks")).cursorNavMock);

let api: ReturnType<typeof installFakeApi>;

function open(path: string) {
  pageState.location = path.split("?")[0];
  window.history.replaceState({}, "", path);
}

beforeEach(() => {
  resetPageState();
  open("/parties");
  api = installFakeApi().get("/api/factory/my-access", factoryFullAccess());
});

afterEach(() => open("/"));

it("keeps one ERP Parties page heading across the actual embedded supplier, customer and profit panels", async () => {
  renderWithProviders(<PartiesHub access={{ fullAccess: true, pageKeys: [] }} />);
  expect(await screen.findByTestId("input-supplier-search")).toBeInTheDocument();
  expect(screen.getAllByRole("heading", { level: 1 }).map((heading) => heading.textContent)).toEqual(["Parties"]);
  expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["Suppliers", "Customers", "Profit Check"]);
  expect(screen.getByRole("tab", { name: "Suppliers", selected: true })).toBeInTheDocument();

  fireEvent.click(screen.getByRole("tab", { name: "Customers" }));
  expect(await screen.findByRole("button", { name: "Add Customer" })).toBeInTheDocument();
  expect(screen.getAllByRole("heading", { level: 1 }).map((heading) => heading.textContent)).toEqual(["Parties"]);

  fireEvent.click(screen.getByRole("tab", { name: "Profit Check" }));
  expect(await screen.findByTestId("select-supplier")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Import Excel" })).toBeInTheDocument();
  expect(screen.getAllByRole("heading", { level: 1 }).map((heading) => heading.textContent)).toEqual(["Parties"]);
});

it.each([
  { Page: Suppliers, title: "Suppliers", landmark: "input-supplier-search" },
  { Page: Customers, title: "Customers", landmark: "button-create-customer" },
])("retains the standalone $title page heading and actions", async ({ Page, title, landmark }) => {
  renderWithProviders(<Page />);
  expect(await screen.findByTestId(landmark)).toBeInTheDocument();
  expect(screen.getAllByRole("heading", { level: 1 }).map((heading) => heading.textContent)).toEqual([title]);
});

it("opens the first permitted ERP Parties tab when Suppliers is unavailable", async () => {
  renderWithProviders(<PartiesHub access={{ fullAccess: false, pageKeys: ["customers"] }} />);
  expect(await screen.findByRole("button", { name: "Add Customer" })).toBeInTheDocument();
  expect(screen.getByRole("tab", { name: "Customers", selected: true })).toBeInTheDocument();
  expect(screen.queryByRole("tab", { name: "Suppliers" })).not.toBeInTheDocument();
});

describe("Factory Parties order and supported links", () => {
  beforeEach(() => {
    pageState.companyType = "factory";
    pageState.appMode = "factory";
    open("/factory/parties");
  });

  it("starts with Suppliers and keeps a single heading above both directories", async () => {
    renderWithProviders(<FactoryPartiesHub />);
    expect(await screen.findByRole("tab", { name: "Suppliers", selected: true })).toBeInTheDocument();
    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["Suppliers", "Customers"]);
    expect(screen.getAllByRole("heading", { level: 1 }).map((heading) => heading.textContent)).toEqual(["Parties"]);
    fireEvent.click(screen.getByRole("tab", { name: "Customers" }));
    expect(await screen.findByRole("button", { name: "Add Customer" })).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 1 }).map((heading) => heading.textContent)).toEqual(["Parties"]);
  });

  it("defaults to Customers when Suppliers is restricted", async () => {
    api.get("/api/factory/my-access", { ...factoryFullAccess(), hiddenCostFields: ["hide_tab_parties_suppliers"] });
    renderWithProviders(<FactoryPartiesHub />);
    expect(await screen.findByRole("tab", { name: "Customers", selected: true })).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Suppliers" })).not.toBeInTheDocument();
  });

  it("preserves explicit Customer links and unrelated parameters despite the new default", async () => {
    open("/factory/parties?section=customers&entry=18");
    renderWithProviders(<FactoryPartiesHub />);
    expect(await screen.findByRole("tab", { name: "Customers", selected: true })).toBeInTheDocument();
    await waitFor(() => expect(window.location.search).toBe("?section=customers&entry=18"));
  });
});
