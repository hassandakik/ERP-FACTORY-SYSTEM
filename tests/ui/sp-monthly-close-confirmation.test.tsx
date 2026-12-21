import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderWithTestUsdCurrency as render } from "./testCurrencyProvider";
import { Router } from "wouter";
import { QuickMonthlyClose } from "@/pages/sp/golden-coast/QuickMonthlyClose";
import { PHASE11_CLOSE, PHASE11_READINESS } from "@/pages/sp/golden-coast/contracts";

const api = vi.hoisted(() => vi.fn());
vi.mock("@/lib/queryClient", async (original) => ({
  ...(await original<typeof import("@/lib/queryClient")>()),
  apiRequest: api,
}));
vi.mock("@/hooks/useExistingRecordChangeAccess", () => ({ useExistingRecordChangeAccess: () => ({ allowed: true }) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
afterEach(cleanup);

it("cancels without a write, blocks a changed plan and confirms the reviewed month once", async () => {
  const periodMonth = "2026-09";
  const key = [PHASE11_READINESS + "?periodMonth=" + periodMonth, 5];
  const plan = { periodMonth, netProfitLossUsd: "380.00", freshStartShareUsd: "190.00", hassanShareUsd: "190.00" };
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  client.setQueryData(key, { ready: true, alreadyClosed: false, plan });
  api.mockImplementation(async (method: string) => ({
    json: async () => (method === "POST" ? { voucher: { id: 1 } } : { ready: false, alreadyClosed: true }),
  }));
  render(
    <QueryClientProvider client={client}>
      <Router>
        <QuickMonthlyClose companyKey={5} periodMonth={periodMonth} />
      </Router>
    </QueryClientProvider>
  );
  const open = () => fireEvent.click(screen.getByTestId("button-sp-split-selected-month"));
  const cancel = () => fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));
  open();
  expect(within(screen.getByRole("dialog")).queryByRole("textbox")).toBeNull();
  cancel();
  open();
  act(() => {
    client.setQueryData(key, {
      ready: true,
      alreadyClosed: false,
      plan: { ...plan, netProfitLossUsd: "400.00", freshStartShareUsd: "200.00", hassanShareUsd: "200.00" },
    });
  });
  await waitFor(() => expect(screen.getByTestId("button-sp-confirm-split")).toBeDisabled());
  cancel();
  expect(api.mock.calls.filter(([method]) => method === "POST")).toHaveLength(0);
  open();
  fireEvent.click(screen.getByTestId("button-sp-confirm-split"));
  await waitFor(() =>
    expect(api).toHaveBeenCalledWith(
      "POST",
      PHASE11_CLOSE,
      expect.objectContaining({ periodMonth, confirmation: "FINALIZE SP PROFIT SPLIT" })
    )
  );
  const writes = api.mock.calls.filter(([method]) => method === "POST");
  expect(writes).toHaveLength(1);
  expect(writes[0][2].clientRequestId).toBe(writes[0][2].idempotencyKey);
});
