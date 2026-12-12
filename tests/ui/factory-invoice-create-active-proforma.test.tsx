/**
 * Invoice create reads the customer's proformas through the line-free summary
 * profile and loads full lines for the active proforma only, after the summary
 * identified it; nothing is read before a customer is chosen.
 */
import React from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/contexts/CompanyContext", () => ({ useCompany: () => ({ selectedCompany: { id: 1 } }) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/contexts/AppModeContext", () => ({ useAppMode: () => "factory" }));
vi.mock("@/lib/factoryApi", () => ({ getApiRequest: () => vi.fn() }));
vi.mock("wouter", () => ({ useLocation: () => ["/factory/invoices/new", vi.fn()], useSearch: () => "" }));

import { useFactoryInvoiceCreateData } from "@/pages/factory/invoice-create/useFactoryInvoiceCreateData";

const requested: string[] = [];
const fetchMock = vi.fn(async (url: string) => {
  requested.push(String(url));
  return { ok: true, json: async () => ({ id: 12, name: "PF-12", lines: [{ articleCode: "A1" }] }) } as Response;
});

function wrapper({ children }: { children: React.ReactNode }) {
  const client = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        queryFn: async ({ queryKey }) => {
          const key = String(queryKey[0]);
          requested.push(key);
          if (key.includes("customer-proformas?")) {
            return [
              { id: 11, name: "PF-11", isActive: false, lineCount: 4 },
              { id: 12, name: "PF-12", isActive: true, lineCount: 2 },
            ];
          }
          return [];
        },
      },
    },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  requested.length = 0;
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("invoice create active proforma", () => {
  it("loads the summary for the chosen customer, then only the active proforma's lines", async () => {
    const { result } = renderHook(() => useFactoryInvoiceCreateData(), { wrapper });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(requested.filter((url) => url.includes("customer-proformas"))).toEqual([]);

    act(() => result.current.setSelectedCustomerId("5"));
    await waitFor(() => expect(result.current.activeProforma).toMatchObject({ id: 12 }));
    expect(requested.filter((url) => url.includes("customer-proformas"))).toEqual([
      "/api/factory/customer-proformas?customerId=5&profile=summary",
      "/api/factory/customer-proformas/12",
    ]);
  });
});
