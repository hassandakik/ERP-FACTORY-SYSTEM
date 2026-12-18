import React from "react";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithTestUsdCurrency as render } from "./testCurrencyProvider";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { RetailLedgerPanel } from "../../client/src/pages/retail/RetailLedgerPanel";

const state = vi.hoisted(() => ({
  role: "Owner",
  location: null as number | null,
  checking: false,
  denied: new Set<string>(),
  read: vi.fn(),
}));
vi.mock("@/contexts/CompanyContext", () => ({
  useCompany: () => ({
    selectedCompany: { id: 7, role: state.role, companyType: "retail", assignedLocationId: state.location },
    isCheckingCompanySession: state.checking,
  }),
}));
vi.mock("@/hooks/useCan", () => ({
  useCan: (_r: string, _a: string, opts: { featureKey: string; legacyAllowed: boolean }) => ({
    allowed: opts.legacyAllowed && !state.denied.has(opts.featureKey),
  }),
}));
vi.mock("@/hooks/useExistingRecordChangeAccess", () => ({ useExistingRecordChangeAccess: () => ({ allowed: true }) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/pages/pos/retailPosTypes", () => ({ readJson: state.read }));

beforeEach(() => {
  state.role = "Owner";
  state.location = null;
  state.checking = false;
  state.denied.clear();
  state.read
    .mockReset()
    .mockImplementation(async (url: string) =>
      url.endsWith("cash-reasons")
        ? { reasons: [] }
        : { opening: null, subLedger: "200.00", ledger: "200.00", difference: "0.00" }
    );
});
afterEach(cleanup);

it("removes cached ledger figures and opening actions when the role, location or grants change", async () => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const panel = () => (
    <QueryClientProvider client={queryClient}>
      <RetailLedgerPanel companyKey={7} banks={[]} ledgers={[]} />
    </QueryClientProvider>
  );
  state.location = 2;
  const view = render(panel());
  await waitFor(() => expect(state.read).toHaveBeenCalledWith("/api/retail/financial/cash-reasons"));
  expect(state.read).not.toHaveBeenCalledWith("/api/retail/financial/inventory-reconciliation");
  state.location = null;
  view.rerender(panel());
  expect(await screen.findByRole("button", { name: "Apply opening" })).toBeDefined();
  expect(screen.getAllByText("200.00")).toHaveLength(2);
  state.denied.add("act_create_voucher");
  view.rerender(panel());
  expect(await screen.findByRole("button", { name: "Preview opening" })).toBeDefined();
  expect(screen.queryByRole("button", { name: "Apply opening" })).toBeNull();
  state.role = "View Only";
  view.rerender(panel());
  await waitFor(() => expect(screen.getAllByText("200.00")).toHaveLength(2));
  expect(screen.queryByRole("button", { name: "Preview opening" })).toBeNull();
  for (const key of ["mod_accounting", "fld_cost_price"]) {
    state.denied.add(key);
    view.rerender(panel());
    expect(screen.queryByText("Stock sub-ledger")).toBeNull();
    expect(screen.queryAllByText("200.00")).toHaveLength(0);
    state.denied.delete(key);
    view.rerender(panel());
    await waitFor(() => expect(screen.getAllByText("200.00")).toHaveLength(2));
  }
  state.checking = true;
  view.rerender(panel());
  expect(screen.queryAllByText("200.00")).toHaveLength(0);
  queryClient.clear();
});

it("discards a preview when the ledger no longer matches the active company", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const panel = (companyKey: number) => (
    <QueryClientProvider client={client}>
      <RetailLedgerPanel companyKey={companyKey} banks={[]} ledgers={[]} />
    </QueryClientProvider>
  );
  const view = render(panel(7));
  const preview = await screen.findByRole("button", { name: "Preview opening" });
  state.read.mockResolvedValueOnce({
    openingDate: "2026-06-15",
    stockRows: 2,
    subLedgerValue: "200.00",
    ledgerBalance: "0.00",
    amount: "200.00",
    blockers: [],
    planHash: "company-seven",
  });
  fireEvent.click(preview);
  await waitFor(() => expect(screen.getByRole("button", { name: "Apply opening" })).toBeEnabled());
  view.rerender(panel(8));
  expect(screen.queryByRole("button", { name: "Apply opening" })).toBeNull();
  expect(screen.queryByText("200.00")).toBeNull();
  view.rerender(panel(7));
  expect(await screen.findByRole("button", { name: "Apply opening" })).toBeDisabled();
});
