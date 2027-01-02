/**
 * Supplier Partner Reports, exercised: the tab lives in a validated ?tab= URL
 * parameter (the default Profit tab keeps the URL clean, unknown values fall
 * back), the profit report reads the current month, the monthly close receives
 * the report month, finalized splits are listed without any client-side split
 * POST, and both Sales Form exports download with the selected range, location
 * and the GC Sales Cash opening account.
 */
import React from "react";
import { cleanup, screen, waitFor } from "@testing-library/react";
import { renderWithTestUsdCurrency as render } from "./testCurrencyProvider";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  apiRequest: vi.fn(),
  downloadFromUrl: vi.fn(async (_url: string, ..._rest: unknown[]) => "sales.xlsx"),
  requested: [] as string[],
}));
vi.mock("@/contexts/CompanyContext", () => ({
  useCompany: () => ({ selectedCompany: { id: 5, role: "Admin", specialRules: { golden_coast: true } } }),
  useOptionalCompany: () => ({ selectedCompany: { id: 5, role: "Admin", specialRules: { golden_coast: true } } }),
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/lib/queryClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/queryClient")>()),
  apiRequest: mocks.apiRequest,
}));
vi.mock("@/lib/exportFile", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/exportFile")>()),
  downloadFromUrl: mocks.downloadFromUrl,
}));
vi.mock("@/pages/sp/golden-coast/QuickMonthlyClose", () => ({
  QuickMonthlyClose: ({ periodMonth }: { periodMonth: string }) => (
    <div data-testid="quick-monthly-close">{periodMonth}</div>
  ),
}));

import SpReports from "@/pages/sp/SpReports";
import { DateFormatProvider } from "@/contexts/DateFormatContext";

const responses: Array<[string, unknown]> = [
  ["/api/auth/me", { id: "u1", role: "Admin" }],
  ["/api/sp/report/profit", { saleCount: 3, totalRevenue: 600, totalCogs: 220, grossProfit: 380, netProfit: 380 }],
  ["/api/sp/profit-splits", [{ id: 4, periodMonth: "2026-09", ourShare: 190, supplierShare: 190 }]],
  ["/api/locations", [{ id: 3, name: "Main Yard" }]],
  // The accounts endpoint answers { accounts }; the page must unwrap it.
  [
    "/api/accounts/all",
    {
      accounts: [
        { id: 9, name: "Main Cash" },
        { id: 11, name: "GC Sales Cash" },
      ],
    },
  ],
];

function currentMonth() {
  const now = new Date();
  const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const last = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  return { month, from: `${month}-01`, to: `${month}-${String(last).padStart(2, "0")}` };
}

function mount(url: string) {
  window.history.replaceState(null, "", url);
  mocks.requested.length = 0;
  const client = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        queryFn: async ({ queryKey }) => {
          const key = String(queryKey[0]);
          mocks.requested.push(key);
          const match = responses.find(([prefix]) => key.startsWith(prefix));
          return match ? match[1] : null;
        },
      },
    },
  });
  render(
    <QueryClientProvider client={client}>
      <DateFormatProvider>
        <SpReports />
      </DateFormatProvider>
    </QueryClientProvider>
  );
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("Supplier Partner Reports tabs", () => {
  it("opens Profit by default with a clean URL and reads the current month", async () => {
    mount("/sp/reports");
    expect(await screen.findByText("3 sales in period")).toBeInTheDocument();
    expect(window.location.search).toBe("");
    const { month, from, to } = currentMonth();
    expect(mocks.requested).toContain(`/api/sp/report/profit?startDate=${from}&endDate=${to}`);
    expect(screen.getByTestId("quick-monthly-close")).toHaveTextContent(month);
    expect(screen.getByTestId("row-sp-split-4")).toHaveTextContent("September 2026");
    // An approved correction is shown inside Gross Profit, never as its own
    // Other Income / (Expense) row.
    const rows = screen.getAllByTestId(/^row-sp-pl-/).map((row) => row.querySelector("span")?.textContent);
    expect(rows).toEqual(["Total Revenue", "COGS (base + landed)", "Gross Profit", "Shared Charges", "Net Profit"]);
    // Splits are finalized by the ledger-derived monthly close, never posted from here.
    expect(mocks.apiRequest).not.toHaveBeenCalled();
  });

  it("deep-links to the Sales Form tab and scrubs unknown tab values", async () => {
    mount("/sp/reports?tab=sales-form");
    expect(await screen.findByTestId("button-sp-export-sales-form")).toBeInTheDocument();
    expect(window.location.search).toBe("?tab=sales-form");
    cleanup();

    mount("/sp/reports?tab=nonsense");
    expect(await screen.findByText("3 sales in period")).toBeInTheDocument();
    expect(window.location.search).toBe("");
  });

  it("writes the chosen tab to the URL and drops it again for the default tab", async () => {
    const user = userEvent.setup();
    mount("/sp/reports");
    await screen.findByText("3 sales in period");
    await user.click(screen.getByTestId("tab-sp-salesform"));
    await waitFor(() => expect(window.location.search).toBe("?tab=sales-form"));
    expect(screen.getByTestId("button-sp-export-sales-form")).toBeInTheDocument();
    await user.click(screen.getByTestId("tab-sp-profit"));
    await waitFor(() => expect(window.location.search).toBe(""));
  });

  it("exports both Sales Forms for the range, with GC Sales Cash as the opening account", async () => {
    const user = userEvent.setup();
    mount("/sp/reports?tab=sales-form");
    const { from, to } = currentMonth();
    await waitFor(() => expect(mocks.requested).toContain("/api/accounts/all"));

    await user.click(await screen.findByTestId("button-sp-export-sales-form"));
    await waitFor(() => expect(mocks.downloadFromUrl).toHaveBeenCalledTimes(1));
    expect(mocks.downloadFromUrl.mock.calls[0][0]).toBe(`/api/sp/sales-form/export?fromDate=${from}&toDate=${to}`);

    await user.click(screen.getByTestId("button-sp-export-sales-form-v2"));
    await waitFor(() => expect(mocks.downloadFromUrl).toHaveBeenCalledTimes(2));
    expect(mocks.downloadFromUrl.mock.calls[1][0]).toBe(
      `/api/sp/sales-form/export-v2?fromDate=${from}&toDate=${to}&cashAccountId=11`
    );
  });
});
