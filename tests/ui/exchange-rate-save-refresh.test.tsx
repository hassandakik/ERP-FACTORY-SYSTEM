/**
 * A company rate is saved through one endpoint from both entry points, and
 * both refresh the same rate-dependent reads after the save is acknowledged:
 *  - the daily popup saves today's company business date as a daily rate;
 *  - Settings saves the chosen effective date;
 *  - the shared refresh drops cached response bodies and refetches only the
 *    saved company's rate-dependent queries, leaving other reads alone.
 */
import React from "react";
import { act, cleanup, render, renderHook, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  apiRequest: vi.fn(),
  dropBodies: vi.fn(),
}));
vi.mock("@/lib/queryClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/queryClient")>()),
  apiRequest: mocks.apiRequest,
}));
vi.mock("@/lib/bandwidthInvalidationPolicy", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/bandwidthInvalidationPolicy")>()),
  invalidateBandwidthReadCaches: mocks.dropBodies,
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/contexts/CompanyContext", () => ({
  useCompany: () => ({ selectedCompany: { id: 7, role: "Admin" } }),
  useOptionalCompany: () => ({ selectedCompany: { id: 7, role: "Admin" } }),
}));

import { DailyRateModal } from "@/components/DailyRateModal";
import { useExchangeRateSettingsData } from "@/components/useExchangeRateSettingsData";
import { exchangeRateReadModels } from "@/lib/invalidateExchangeRateReadModels";
import { queryClient } from "@/lib/queryClient";
import { DateFormatProvider } from "@/contexts/DateFormatContext";

const TODAY = "2026-11-30";

beforeEach(() => {
  window.localStorage.clear();
  mocks.apiRequest.mockReset().mockImplementation(async (method: string, url: string) => {
    // The daily popup's "has today's rate been set" probe now goes through the
    // shared apiRequest layer (not a raw fetch), so answer that GET with the
    // check-today shape and every other call with the saved-rate shape.
    if (method === "GET" && typeof url === "string" && url.startsWith("/api/exchange-rates/check-today")) {
      return { ok: true, json: async () => ({ hasRate: false, today: TODAY, latestRate: null }) };
    }
    return { ok: true, json: async () => ({ id: 1, fxRevaluation: null }) };
  });
  mocks.dropBodies.mockClear();
  seedRates();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, json: async () => ({ hasRate: false, today: TODAY, latestRate: null }) }))
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function seededClient() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity }, mutations: { retry: false } },
  });
  client.setQueryData(["/api/auth/me"], { id: "u1", username: "admin", role: "Admin" });
  client.setQueryData(["/api/companies/7"], { id: 7, baseCurrency: "USD", displayCurrency: "ZMW" });
  return client;
}

function seedRates() {
  queryClient.clear();
  queryClient.setQueryData(["/api/exchange-rates", 7], []);
  queryClient.setQueryData(["/api/exchange-rates", 8], []);
  queryClient.setQueryData(["/api/vouchers", 7], []);
}

/** Only the saved company's rates are read again, after the cached responses are dropped. */
function expectCompanyRatesRefreshed() {
  expect(mocks.dropBodies).toHaveBeenCalledWith("all");
  expect(queryClient.getQueryState(["/api/exchange-rates", 7])?.isInvalidated).toBe(true);
  expect(queryClient.getQueryState(["/api/exchange-rates", 8])?.isInvalidated).toBe(false);
  expect(queryClient.getQueryState(["/api/vouchers", 7])?.isInvalidated).toBe(false);
}

describe("saving a company exchange rate", () => {
  it("saves today's business-date rate from the daily popup, then refreshes the shared reads", async () => {
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={seededClient()}>
        <DailyRateModal companyId={7} />
      </QueryClientProvider>
    );
    await user.type(await screen.findByTestId("input-daily-rate"), "21.5");
    await user.click(screen.getByTestId("button-save-daily-rate"));
    await waitFor(expectCompanyRatesRefreshed);
    expect(mocks.apiRequest).toHaveBeenCalledWith("POST", "/api/exchange-rates", {
      fromCurrency: "USD",
      toCurrency: "ZMW",
      rate: "21.5",
      effectiveDate: TODAY,
      daily: true,
    });
  });

  it("saves the chosen effective date from Settings, then refreshes the same reads", async () => {
    const client = seededClient();
    client.setQueryData(["/api/exchange-rates/check-today", 7], { today: TODAY, hasRate: true });
    const { result } = renderHook(() => useExchangeRateSettingsData(), {
      wrapper: ({ children }) => (
        <QueryClientProvider client={client}>
          <DateFormatProvider>{children}</DateFormatProvider>
        </QueryClientProvider>
      ),
    });
    act(() => result.current.createRateMutation.mutate({ rate: "22", effectiveDate: "2026-11-02" }));
    await waitFor(expectCompanyRatesRefreshed);
    expect(mocks.apiRequest).toHaveBeenCalledWith("POST", "/api/exchange-rates", {
      fromCurrency: "USD",
      toCurrency: "ZMW",
      rate: "22",
      effectiveDate: "2026-11-02",
    });
  });

  it("refreshes the saved company's rate-dependent queries and drops cached response bodies", async () => {
    seedRates();
    await Promise.all(exchangeRateReadModels(7).map((filters) => queryClient.invalidateQueries(filters)));
    expectCompanyRatesRefreshed();
  });
});
