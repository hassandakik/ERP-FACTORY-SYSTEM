import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_INTELLIGENCE_CONFIG } from "@shared/factoryIntelligence/config";
import { INTELLIGENCE_FEATURES, normalizeSwitches } from "@shared/factoryIntelligence/features";
import { DEFAULT_PREFERENCES } from "@shared/factoryIntelligence/requests";
import type { SimulatorReport } from "@shared/factoryIntelligence/report";
import { DateFormatProvider } from "@/contexts/DateFormatContext";
import FeaturePage from "./FeaturePages";
import IntelligenceSettings from "./settings/IntelligenceSettings";
import { MISSING, useCellFormat } from "./useCellFormat";

const api = vi.hoisted(() => ({ request: vi.fn(), answers: new Map<string, unknown>(), asked: [] as string[] }));
vi.mock("@/contexts/CompanyContext", () => ({
  useCompany: () => ({ selectedCompany: { id: 7, name: "Factory", role: "Owner" } }),
  useOptionalCompany: () => ({ selectedCompany: { id: 7, name: "Factory", role: "Owner" } }),
}));
vi.mock("@/hooks/use-usd-report-projection", async () => {
  const { createUsdReportProjection } = await import("@/lib/usdReportProjection");
  const projection = createUsdReportProjection({ selectedCurrency: "USD", exchangeRate: null });
  return { useUsdReportProjection: () => projection };
});
vi.mock("@/lib/factoryApi", () => ({ factoryApiRequest: api.request }));

const SUITE = "/api/factory/intelligence-suite";
function show(node: ReactNode) {
  const client = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        queryFn: ({ queryKey }) => {
          const url = String(queryKey[0]);
          api.asked.push(url);
          const path = url.split("?")[0] ?? url;
          if (!api.answers.has(path)) throw new Error(`No answer for ${url}`);
          return api.answers.get(path);
        },
      },
    },
  });
  return render(
    <QueryClientProvider client={client}>
      <DateFormatProvider>{node}</DateFormatProvider>
    </QueryClientProvider>
  );
}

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
  period: { from: "2026-03-01", to: "2026-03-31", today: "2026-04-02" },
  timezone: "Asia/Beirut",
  currency: "USD",
  generatedAt: "2026-04-02T09:00:00Z",
  warnings: [],
  kpis: [],
  charts: [],
  tables: [],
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
} as unknown as SimulatorReport;

beforeEach(() => {
  api.answers.clear();
  api.asked.length = 0;
  api.request.mockReset();
});

describe("Factory Intelligence settings", () => {
  it("shows ten independent switches, all off, and saves only what changed", async () => {
    api.answers.set(`${SUITE}/settings`, settings());
    api.answers.set(`${SUITE}/settings/options`, { accounts: [], departments: [], destinations: [], companies: [] });
    api.answers.set(`${SUITE}/settings/history`, []);
    api.request.mockResolvedValue({ json: () => Promise.resolve(settings({ "stock-aging": true })) });
    show(<IntelligenceSettings />);
    await screen.findByTestId("switch-stock-aging");
    for (const { key } of INTELLIGENCE_FEATURES) expect(screen.getByTestId(`switch-${key}`)).not.toBeChecked();
    fireEvent.click(screen.getByTestId("switch-stock-aging"));
    fireEvent.click(await screen.findByRole("button", { name: /save changes/i }));
    await waitFor(() => expect(api.request).toHaveBeenCalled());
    const [method, url, body] = api.request.mock.calls[0] ?? [];
    expect([method, url]).toEqual(["PUT", `${SUITE}/settings`]);
    expect(body).toMatchObject({
      expectedRevision: 3,
      action: "save",
      switches: settings({ "stock-aging": true }).switches,
    });
  });
});

describe("Price Simulator page", () => {
  it("shows a what-if result in the browser and offers no way to change a price", async () => {
    api.answers.set(`${SUITE}/price-simulator/preferences`, DEFAULT_PREFERENCES);
    api.answers.set(`${SUITE}/price-simulator/report`, simulator);
    api.answers.set(`${SUITE}/price-simulator/scenarios`, []);
    show(<FeaturePage feature="price-simulator" />);
    const value = await screen.findByTestId("kpi-value");
    expect(value).toHaveTextContent("$1,000.00");
    fireEvent.click(screen.getByTestId("button-add-change"));
    fireEvent.change(screen.getByTestId("input-price-percent"), { target: { value: "10" } });
    await waitFor(() => expect(screen.getByTestId("kpi-value")).toHaveTextContent("$1,100.00"));
    expect(within(screen.getByTestId("kpi-value")).getByText("Simulated")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /apply/i })).toBeNull();
    expect(api.request).not.toHaveBeenCalled();
    expect(api.asked.filter((url) => url.includes("/report"))).toHaveLength(1);
  });

  it("explains a refused report instead of showing zeros", async () => {
    api.answers.set(`${SUITE}/price-simulator/preferences`, DEFAULT_PREFERENCES);
    show(<FeaturePage feature="price-simulator" />);
    expect(await screen.findByText(/could not be loaded/i)).toBeInTheDocument();
    expect(screen.queryByTestId("intelligence-kpis")).toBeNull();
  });
});

describe("report cells", () => {
  it("keeps missing apart from zero and puts the sign before the currency", async () => {
    const client = new QueryClient();
    const { result } = renderHook(() => useCellFormat(), {
      wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
    });
    await act(() => Promise.resolve());
    expect(result.current.cell(null, "money")).toBe(MISSING);
    expect(result.current.cell(0, "money")).toBe("$0.00");
    expect(result.current.cell(-1234.5, "money")).toBe("-$1,234.50");
    expect(result.current.cell(0.0589, "rate")).toBe("$0.0589");
  });
});
