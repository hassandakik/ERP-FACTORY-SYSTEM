/**
 * The historical opening resolver, exercised: unresolved openings are listed
 * for the selected company, a foreign currency needs a positive historical
 * rate before it can be resolved, and resolving sends the native amount, the
 * chosen currency and that rate (USD resolves at the identity rate) to the
 * explicit resolution endpoint.
 */
import React from "react";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  apiRequest: vi.fn(async () => ({ json: async () => ({}) })),
}));
vi.mock("@/lib/queryClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/queryClient")>()),
  apiRequest: mocks.apiRequest,
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/contexts/CurrencyContext", () => ({ useCurrencyContext: () => ({ displayCurrency: "CFA" }) }));
vi.mock("@/contexts/CompanyContext", () => ({ useCompany: () => ({ selectedCompany: { id: 9 } }) }));

import { HistoricalOpeningResolver } from "@/pages/accounts/HistoricalOpeningResolver";

const unresolved = [
  { entity_type: "customer", id: 41, name: "Dakar Buyer", code: "C-41", raw_amount: "600000", side: "Dr" },
  { entity_type: "ledger", id: 7, name: "Old Cash", code: "CASH-OLD", raw_amount: "250", side: "Dr" },
];

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(["/api/accounts/multi-currency/unresolved-openings", 9], unresolved);
  render(
    <QueryClientProvider client={client}>
      <HistoricalOpeningResolver />
    </QueryClientProvider>
  );
}

const rowOf = (name: string) => screen.getByText(name).closest("tr") as HTMLElement;

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("historical opening resolver", () => {
  it("needs a positive historical rate for a foreign currency and sends it with the native amount", async () => {
    const user = userEvent.setup();
    mount();
    expect(screen.getByText("Resolve Historical Opening & Asset Values")).toBeInTheDocument();
    const row = rowOf("Dakar Buyer");
    await user.click(within(row).getByRole("combobox"));
    await user.click(await screen.findByRole("option", { name: "CFA" }));
    const resolve = within(row).getByRole("button", { name: "Resolve" });
    expect(resolve).toBeDisabled();
    await user.type(within(row).getByPlaceholderText("e.g. 600"), "0");
    expect(resolve).toBeDisabled();
    await user.clear(within(row).getByPlaceholderText("e.g. 600"));
    await user.type(within(row).getByPlaceholderText("e.g. 600"), "655.957");
    await user.click(resolve);
    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalledTimes(1));
    expect(mocks.apiRequest).toHaveBeenCalledWith("PUT", "/api/accounts/multi-currency/opening-balance/customer/41", {
      nativeAmount: "600000",
      currency: "CFA",
      historicalRate: "655.957",
      side: "Dr",
    });
  });

  it("resolves a USD opening at the identity rate", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(within(rowOf("Old Cash")).getByRole("button", { name: "Resolve" }));
    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalledTimes(1));
    expect(mocks.apiRequest).toHaveBeenCalledWith("PUT", "/api/accounts/multi-currency/opening-balance/ledger/7", {
      nativeAmount: "250",
      currency: "USD",
      historicalRate: "1",
      side: "Dr",
    });
  });
});
