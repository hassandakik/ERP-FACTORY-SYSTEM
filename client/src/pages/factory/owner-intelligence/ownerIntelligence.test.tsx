import type { ContextType, ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_INTELLIGENCE_CONFIG } from "@shared/factoryIntelligence/config";
import { INTELLIGENCE_FEATURES, normalizeSwitches } from "@shared/factoryIntelligence/features";
import { DEFAULT_PREFERENCES } from "@shared/factoryIntelligence/requests";
import type { SimulatorReport } from "@shared/factoryIntelligence/report";
import { CompanyContext } from "@/contexts/CompanyContext";
import { CurrencyProvider } from "@/contexts/CurrencyContext";
import { DateFormatProvider } from "@/contexts/DateFormatContext";
import FeaturePage from "./FeaturePages";
import IntelligenceSettings from "./settings/IntelligenceSettings";
import { MISSING, useCellFormat } from "./useCellFormat";

const SUITE = "/api/factory/intelligence-suite";
const answers = new Map<string, unknown>();
const asked: string[] = [];
const written: { method: string; url: string; body: unknown }[] = [];
const company: ContextType<typeof CompanyContext> = {
  selectedCompany: { id: 7, code: "F7", name: "Factory", active: true, role: "Owner", companyType: "factory" },
  companies: [],
  isLoading: false,
  isCheckingCompanySession: false,
  error: null,
  selectCompany: () => Promise.resolve(true),
};

/** Stands in for the server: reads come from `answers`, writes are recorded and echo their switches back. */
function serve(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(input instanceof Request ? input.url : String(input), "http://localhost").pathname;
  const method = init?.method ?? "GET";
  if (method === "GET") asked.push(url);
  else written.push({ method, url, body: JSON.parse(String(init?.body ?? "null")) });
  const known = answers.has(url);
  return Promise.resolve(
    new Response(JSON.stringify(known ? answers.get(url) : { message: "Switched off" }), {
      status: known ? 200 : 403,
      headers: { "content-type": "application/json" },
    })
  );
}

const inApp = (client: QueryClient, node: ReactNode) => (
  <QueryClientProvider client={client}>
    <CompanyContext.Provider value={company}>
      <CurrencyProvider>
        <DateFormatProvider>{node}</DateFormatProvider>
      </CurrencyProvider>
    </CompanyContext.Provider>
  </QueryClientProvider>
);
const newClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        queryFn: async ({ queryKey }) => {
          const response = await fetch(String(queryKey[0]));
          if (!response.ok) throw new Error(`Refused: ${response.status}`);
          return response.json() as Promise<unknown>;
        },
      },
    },
  });
const show = (node: ReactNode) => render(inApp(newClient(), node));

const settings = (on: Record<string, boolean> = {}) => ({
  switches: normalizeSwitches(on),
  config: DEFAULT_INTELLIGENCE_CONFIG,
  revision: 3,
  updatedBy: null,
  updatedAt: null,
});

const simulator: SimulatorReport = {
  feature: "price-simulator",
  title: "Price Simulator",
  period: { from: "2026-03-01", to: "2026-03-31" },
  timezone: "Asia/Beirut",
  currency: "USD",
  generatedAt: "2026-04-02T09:00:00Z",
  costsHidden: false,
  warnings: [],
  kpis: [],
  charts: [],
  tables: [],
  destinations: ["Beira"],
  baseline: {
    rows: [
      {
        item: "A1",
        label: "Shirt",
        category: "Shirts",
        grade: "A",
        destination: "Beira",
        bales: 10,
        kg: 500,
        price: 100,
      },
    ],
    materialCost: 300,
    laborCost: 100,
    expenseCost: 50,
    fixedCost: 120,
    variableOther: 30,
  },
};

afterEach(() => {
  vi.unstubAllGlobals();
});
beforeEach(() => {
  answers.clear();
  asked.length = 0;
  written.length = 0;
  vi.stubGlobal("fetch", serve);
});

describe("Factory Intelligence settings", () => {
  it("shows ten independent switches, all off, and saves only what changed", async () => {
    answers.set(`${SUITE}/settings`, settings());
    answers.set(`${SUITE}/settings/options`, { accounts: [], departments: [], destinations: [], companies: [] });
    answers.set(`${SUITE}/settings/history`, []);
    show(<IntelligenceSettings />);
    await screen.findByTestId("switch-stock-aging");
    for (const { key } of INTELLIGENCE_FEATURES) expect(screen.getByTestId(`switch-${key}`)).not.toBeChecked();
    fireEvent.click(screen.getByTestId("switch-stock-aging"));
    fireEvent.click(await screen.findByRole("button", { name: /save changes/i }));
    await waitFor(() => expect(written).toHaveLength(1));
    expect(written[0]).toMatchObject({
      method: "PUT",
      url: `${SUITE}/settings`,
      body: {
        expectedRevision: 3,
        action: "save",
        switches: settings({ "stock-aging": true }).switches,
      },
    });
  });
});

describe("Price Simulator page", () => {
  it("shows a what-if result in the browser and offers no way to change a price", async () => {
    answers.set(`${SUITE}/price-simulator/preferences`, DEFAULT_PREFERENCES);
    answers.set(`${SUITE}/price-simulator/report`, simulator);
    answers.set(`${SUITE}/price-simulator/scenarios`, []);
    show(<FeaturePage feature="price-simulator" />);
    const value = await screen.findByTestId("kpi-value");
    expect(value).toHaveTextContent("$1,000.00");
    fireEvent.click(screen.getByTestId("button-add-change"));
    fireEvent.change(screen.getByTestId("input-price-percent"), { target: { value: "10" } });
    await waitFor(() => expect(screen.getByTestId("kpi-value")).toHaveTextContent("$1,100.00"));
    expect(within(screen.getByTestId("kpi-value")).getByText("Simulated")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /apply/i })).toBeNull();
    expect(written).toEqual([]);
    expect(asked.filter((url) => url.includes("/report"))).toHaveLength(1);
  });

  it("explains a refused report instead of showing zeros", async () => {
    answers.set(`${SUITE}/price-simulator/preferences`, DEFAULT_PREFERENCES);
    show(<FeaturePage feature="price-simulator" />);
    expect(await screen.findByText(/could not be loaded/i)).toBeInTheDocument();
    expect(screen.queryByTestId("intelligence-kpis")).toBeNull();
  });
});

describe("report cells", () => {
  it("keeps missing apart from zero and puts the sign before the currency", async () => {
    const client = newClient();
    const { result } = renderHook(() => useCellFormat(), {
      wrapper: ({ children }) => inApp(client, children),
    });
    await act(() => Promise.resolve());
    expect(result.current.cell(null, "money")).toBe(MISSING);
    expect(result.current.cell(0, "money")).toBe("$0.00");
    expect(result.current.cell(-1234.5, "money")).toBe("-$1,234.50");
    expect(result.current.cell(0.0589, "rate")).toBe("$0.0589");
  });
});
