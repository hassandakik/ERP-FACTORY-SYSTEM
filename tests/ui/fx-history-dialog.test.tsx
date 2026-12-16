import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { FxHistoryDialog, type FxHistoryDialogProps } from "@/components/netposition/FxHistoryDialog";

const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/queryClient", () => ({ apiRequest: request }));
afterEach(cleanup);

function report(props: Partial<FxHistoryDialogProps>) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  request
    .mockReset()
    .mockImplementation(async () => Response.json({ companyId: 7, mode: "erp", entries: [], accounts: [] }));
  render(
    <QueryClientProvider client={client}>
      <FxHistoryDialog open onOpenChange={vi.fn()} scope="erp" companyId={7} asOf="2026-12-01" {...props} />
    </QueryClientProvider>
  );
}

it("keeps the snapshot cutoff while switching from one ledger to company rates", async () => {
  report({
    gain: { value: 12, breakdown: [{ label: "EUR Bank", sourceKey: "ledger:2", usd: 12, native: "10 EUR" }] },
    loss: { value: 4 },
  });
  expect(screen.getByText("Net FX result").parentElement).toHaveTextContent("$8.00");
  fireEvent.click(await screen.findByText("EUR Bank"));
  fireEvent.click(screen.getByText("View transactions"));
  const endpoint = "/api/accounts/multi-currency/fx-activity";
  await waitFor(() =>
    expect(request).toHaveBeenCalledWith("GET", endpoint + "?view=transactions&to=2026-12-01&sourceKey=ledger%3A2")
  );
  fireEvent.click(screen.getByText("Exchange rates"));
  await waitFor(() => expect(request).toHaveBeenCalledWith("GET", endpoint + "?view=rates&to=2026-12-01"));
});

it("rejects ERP evidence in Factory and leaves missing historical totals blank", async () => {
  report({ scope: "factory", historical: true });
  expect(screen.getByText("Net FX result").parentElement).toHaveTextContent("—");
  expect(await screen.findByText(/Company context changed/)).toBeInTheDocument();
  expect(request).toHaveBeenCalledWith("GET", "/api/factory/net-position/fx-activity?view=accounts&to=2026-12-01");
});
