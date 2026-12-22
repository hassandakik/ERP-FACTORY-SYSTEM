import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { companyQueryKey } from "../../client/src/lib/companyQueryScope";
import { activateCompanyCacheScope, beginCompanyCacheTransition } from "../../client/src/lib/companyCacheScope";
import { RetailSackTripCorrection } from "../../client/src/pages/retail/RetailSackTripCorrection";
import { RetailSackPayments, type SackSettlement } from "../../client/src/pages/retail/RetailSackPayments";
import { RetailSackFactoryReconciliation } from "../../client/src/pages/retail/RetailSackFactoryReconciliation";
import { RetailSackManagementButton } from "../../client/src/pages/retail/RetailSackManagement";

const mocks = vi.hoisted(() => ({
  selected: { id: 7, role: "Owner", assignedLocationId: null as number | null },
  checking: false,
  factoryRole: "Owner",
  get: vi.fn(),
  api: vi.fn(),
  confirm: vi.fn(),
  prompt: vi.fn(),
  invalidate: vi.fn(),
}));
vi.mock("@/contexts/CompanyContext", () => ({
  useCompany: () => ({
    selectedCompany: { ...mocks.selected, companyType: "retail" },
    isCheckingCompanySession: mocks.checking,
    companies: [
      {
        id: 11,
        name: "Factory",
        active: true,
        role: mocks.factoryRole,
        companyType: "factory",
        assignedLocationId: null,
      },
    ],
  }),
}));
vi.mock("@/lib/queryClient", () => ({ apiRequest: mocks.api, queryClient: { invalidateQueries: mocks.invalidate } }));
vi.mock("@/components/ConfirmHost", () => ({ confirmAction: mocks.confirm, promptText: mocks.prompt }));
vi.mock("../../client/src/pages/retail/retailInventoryTypes", () => ({ getJson: mocks.get }));
vi.mock("../../client/src/pages/retail/retailSupplierImportSpreadsheet", () => ({ localISODate: () => "2026-10-20" }));
vi.mock("../../client/src/pages/retail/FactorySackIntakeLookup", () => ({ FactorySackIntakeLookup: () => null }));
vi.mock("../../client/src/pages/retail/RetailSackContents", () => ({ RetailSackContents: () => null }));
vi.mock("../../client/src/pages/retail/RetailSackSubmissionReview", () => ({ RetailSackSubmissionReview: () => null }));
vi.mock("../../client/src/pages/retail/RetailSackOffloadDialog", () => ({ RetailSackOffloadDialog: () => null }));
const review = {
  identity: { dispatchId: 44, revision: 2 },
  totalBales: 1,
  factoryReceivable: "20.00",
  retailPayable: "20.00",
  factoryDate: "2026-10-20",
  factoryStatus: "CONSOLIDATED",
  records: [{ baleId: 10, receiptId: 8, status: "submitted", voucherId: 19 }],
  blockers: [],
  reviewFingerprint: "review-1",
};
const reconciliation: SackSettlement = {
  paymentAvailable: true,
  paymentAccounts: {
    retail: [{ type: "bank", id: 4, name: "Retail bank" }],
    factory: [{ type: "cash", id: 9, name: "Factory cash" }],
  },
  settlement: {
    paid: "0.00",
    factoryOutstanding: "20.00",
    retailOutstanding: "20.00",
    remainingByReceipt: { "8": "20.00" },
    unallocatedPartyActivity: false,
    payments: [],
  },
};
function harness(component: React.ReactElement, denied: string[] = []) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, queryFn: async () => [] }, mutations: { retry: false } },
  });
  client.setQueryData(
    companyQueryKey("/api/my-permissions", 7),
    denied.map((featureKey) => ({ featureKey, enabled: false }))
  );
  return {
    ...render(component, {
      wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
    }),
    client,
  };
}
function pendingConfirm() {
  let finish!: (result: boolean) => void;
  mocks.confirm.mockImplementationOnce(
    () =>
      new Promise<boolean>((resolve) => {
        finish = resolve;
      })
  );
  return async () => {
    await waitFor(() => expect(mocks.confirm).toHaveBeenCalled());
    await act(async () => finish(true));
  };
}
beforeEach(() => {
  vi.resetAllMocks();
  mocks.checking = false;
  mocks.factoryRole = "Owner";
  mocks.selected = { id: 7, role: "Owner", assignedLocationId: null };
  activateCompanyCacheScope(7);
  mocks.api.mockResolvedValue({ json: async () => ({ operationId: 8 }) });
  mocks.invalidate.mockResolvedValue(undefined);
});
afterEach(cleanup);
describe("Sack accounting operator reviews", () => {
  it.each(["act_import_data", "fld_cost_price"])("keeps intake closed when the owner lacks %s", (permission) => {
    harness(<RetailSackManagementButton companyId={7} />, [permission]);
    expect(screen.queryByRole("button", { name: "Sack Management" })).toBeNull();
    expect(mocks.get).not.toHaveBeenCalled();
  });
  it("closes open intake when a location is assigned or the company is being verified", async () => {
    mocks.get.mockImplementation(async (url: string) =>
      url.includes("?limit=") ? { rows: [], nextOffset: null } : []
    );
    const page = <RetailSackManagementButton companyId={7} />;
    const ui = harness(page);
    fireEvent.click(screen.getByRole("button", { name: "Sack Management" }));
    await screen.findByText("No sack intakes yet.");
    mocks.selected.assignedLocationId = 5;
    ui.rerender(<RetailSackManagementButton companyId={7} />);
    expect(screen.queryByRole("dialog")).toBeNull();
    mocks.checking = true;
    mocks.selected.assignedLocationId = null;
    ui.rerender(<RetailSackManagementButton companyId={7} />);
    expect(screen.queryByRole("button", { name: "Sack Management" })).toBeNull();
  });
  it("rechecks posting access while a receipt confirmation is open", async () => {
    const record = {
      operationId: 8,
      sourceType: "external",
      sackReference: "EXT-8",
      status: "draft",
      confirmationAvailable: true,
      supplierId: 2,
      locationId: 5,
      totalCost: "20.00",
      currency: "USD",
      invoiceDate: "2026-10-20",
      contents: [],
    };
    mocks.get.mockImplementation(async (url: string) =>
      url.includes("?limit=") ? { rows: [record], nextOffset: null } : url.endsWith("/8") ? record : []
    );
    const ui = harness(<RetailSackManagementButton companyId={7} />);
    fireEvent.click(screen.getByRole("button", { name: "Sack Management" }));
    fireEvent.click(await screen.findByRole("button", { name: "EXT-8" }));
    const finish = pendingConfirm();
    fireEvent.click(await screen.findByRole("button", { name: "Confirm pending receipt" }));
    await waitFor(() => expect(mocks.confirm).toHaveBeenCalled());
    act(() => {
      ui.client.setQueryData(companyQueryKey("/api/my-permissions", 7), [
        { featureKey: "act_create_voucher", enabled: false },
      ]);
    });
    await waitFor(() => expect(screen.queryByRole("button", { name: "Confirm pending receipt" })).toBeNull());
    await finish();
    expect(mocks.api).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Discard draft" })).toBeTruthy();
  });
  it("shows the local receipt but hides paired actions when the Factory role is restricted", async () => {
    mocks.factoryRole = "View Only";
    const record = {
      operationId: 8,
      sourceType: "factory",
      factoryCompanyId: 11,
      sackReference: "BALE-8",
      status: "draft",
      confirmationAvailable: true,
      reversalAvailable: true,
      supplierId: 2,
      locationId: 5,
      totalCost: "20.00",
      currency: "USD",
      invoiceDate: "2026-10-20",
      contents: [],
    };
    mocks.get.mockImplementation(async (url: string) =>
      url.includes("?limit=") ? { rows: [record], nextOffset: null } : url.endsWith("/8") ? record : []
    );
    harness(<RetailSackManagementButton companyId={7} />);
    fireEvent.click(screen.getByRole("button", { name: "Sack Management" }));
    fireEvent.click(await screen.findByRole("button", { name: "BALE-8" }));
    await screen.findByText("BALE-8 · draft");
    expect(screen.queryByRole("button", { name: "Review trip" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Review Factory trip reversal" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Confirm pending receipt" })).toBeNull();
  });
  it("shows settlement history without offering paired payments when voucher creation is disabled", () => {
    harness(
      <RetailSackPayments
        canApproveInFactory
        data={reconciliation}
        companyId={7}
        sackId={8}
        disabled={false}
        onChanged={async () => undefined}
      />,
      ["act_create_voucher"]
    );
    expect(screen.getByText(/Paired payments USD/)).toBeTruthy();
    expect(screen.queryByText("Record a payment")).toBeNull();
    expect(screen.queryByText("Paid from Retail")).toBeNull();
  });
  it("hides payment account choices when the corresponding Factory role changes", () => {
    harness(
      <RetailSackPayments
        canApproveInFactory={false}
        data={reconciliation}
        companyId={7}
        sackId={8}
        disabled={false}
        onChanged={async () => undefined}
      />
    );
    expect(screen.getByText(/Paired payments USD/)).toBeTruthy();
    expect(screen.queryByText("Record a payment")).toBeNull();
  });
  it("records the sack item name and optional article code on an external sack", async () => {
    mocks.selected = { id: 7, role: "Admin", assignedLocationId: null };
    mocks.get.mockImplementation(async (url: string) =>
      url.includes("?limit=")
        ? { rows: [], nextOffset: null }
        : url === "/api/suppliers"
          ? [{ id: 21, legalName: "Textiles" }]
          : url === "/api/locations"
            ? [{ id: 4, name: "Shop" }]
            : []
    );
    harness(<RetailSackManagementButton companyId={7} />);
    fireEvent.click(screen.getByRole("button", { name: "Sack Management" }));
    fireEvent.click(screen.getByRole("button", { name: "External supplier" }));
    await screen.findByRole("option", { name: "Textiles" });
    for (const [label, value] of [
      ["Supplier", "21"],
      ["Receiving location", "4"],
      ["Sack barcode / reference", "EXT-31"],
      ["Supplier invoice reference", "INV-31"],
      ["Sack item name", " Cream "],
      ["Article code (optional)", " ART-8 "],
      ["Total sack cost (USD)", "23.50"],
    ])
      fireEvent.change(screen.getByLabelText(label, { exact: true }), { target: { value } });
    fireEvent.click(screen.getByRole("button", { name: "Import sack / save draft" }));
    await waitFor(() =>
      expect(mocks.api).toHaveBeenCalledWith(
        "POST",
        "/api/retail/sack-intake",
        expect.objectContaining({
          sourceType: "external",
          baleType: "Cream",
          articleCode: "ART-8",
          sackReference: "EXT-31",
          totalCost: "23.50",
        })
      )
    );
  });
  it("links a physically received and reversed sack to its historical profitability report", async () => {
    mocks.selected = { id: 7, role: "Admin", assignedLocationId: null };
    const reversed = {
      operationId: 8,
      sourceType: "external",
      sackReference: "EXT-8",
      status: "reversed",
      reversedFromStatus: "pending",
      supplierId: 21,
      locationId: 4,
      totalCost: "23.50",
      currency: "USD",
      invoiceDate: "2026-11-05",
      contents: [],
    };
    mocks.get.mockImplementation(async (url: string) =>
      url.includes("?limit=") ? { rows: [reversed], nextOffset: null } : url.endsWith("/8") ? reversed : []
    );
    harness(<RetailSackManagementButton companyId={7} />);
    fireEvent.click(screen.getByRole("button", { name: "Sack Management" }));
    fireEvent.click(await screen.findByRole("button", { name: "EXT-8" }));
    expect((await screen.findByRole("link", { name: "View sack profitability" })).getAttribute("href")).toBe(
      "/retail/inventory?sackReport=profitability&reportCompany=7&sackId=8"
    );
  });
  it("adopts the selected original payable and version without creating a second supplier credit", async () => {
    const record = {
      operationId: 8,
      sourceType: "factory",
      factoryCompanyId: 11,
      sackReference: "BALE-8",
      status: "awaiting_receipt",
      existingPayableVoucherId: 19,
      voucherId: 19,
      confirmationAvailable: true,
      version: 3,
      supplierId: 2,
      locationId: 5,
      totalCost: "20.00",
      currency: "USD",
      invoiceDate: "2026-10-20",
      contents: [],
    };
    mocks.get.mockImplementation(async (url: string) =>
      url.includes("?limit=") ? { rows: [record], nextOffset: null } : url.endsWith("/8") ? record : []
    );
    mocks.confirm.mockResolvedValue(true);
    harness(<RetailSackManagementButton companyId={7} />);
    fireEvent.click(screen.getByRole("button", { name: "Sack Management" }));
    fireEvent.click(await screen.findByRole("button", { name: "BALE-8" }));
    fireEvent.click(await screen.findByRole("button", { name: "Receive against voucher #19" }));
    await waitFor(() =>
      expect(mocks.api).toHaveBeenCalledWith("POST", "/api/retail/sack-intake/8/confirm", {
        expectedVersion: 3,
        confirmExistingPayable: true,
        adoptPayableVoucherId: 19,
      })
    );
  });
  it("preserves the payment draft during a reconciliation refresh and rechecks the balance before posting", async () => {
    const initial = { ...reconciliation, lines: [] };
    let resolveRefresh!: (result: typeof initial) => void;
    mocks.get.mockResolvedValueOnce(initial).mockReturnValueOnce(new Promise((done) => (resolveRefresh = done)));
    harness(
      <RetailSackFactoryReconciliation companyId={7} sackId={8} version={2} disabled={false} canApproveInFactory />
    );
    fireEvent.click(screen.getByRole("button", { name: "Review trip" }));
    fireEvent.click(await screen.findByText("Record a payment"));
    fireEvent.change(screen.getByLabelText("Paid from Retail"), { target: { value: "bank:4" } });
    fireEvent.change(screen.getByLabelText("Received by Factory"), { target: { value: "cash:9" } });
    fireEvent.change(screen.getByLabelText("Transfer reference"), { target: { value: "BANK-12345" } });
    fireEvent.change(screen.getByLabelText("Evidence of payment and receipt"), {
      target: { value: "Both banks confirmed" },
    });
    const amount = screen.getByPlaceholderText("Amount to apply");
    fireEvent.change(amount, { target: { value: "4" } });
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Refresh" })).toBeDisabled());
    expect(amount).toBeEnabled();
    fireEvent.change(amount, { target: { value: "4.34" } });
    expect(screen.getByRole("button", { name: "Record USD 4.34" })).toBeDisabled();
    await act(async () =>
      resolveRefresh({ ...initial, settlement: { ...initial.settlement, remainingByReceipt: { "8": "2.00" } } })
    );
    await screen.findByText("Receipt #8 · USD 2.00 due");
    expect(screen.getByLabelText("Transfer reference")).toHaveValue("BANK-12345");
    expect(amount).toHaveValue("4.34");
    expect(screen.getByRole("button", { name: "Record USD 4.34" })).toBeDisabled();
    fireEvent.change(amount, { target: { value: "2.00" } });
    expect(screen.getByRole("button", { name: "Record USD 2.00" })).toBeEnabled();
    expect(mocks.api).not.toHaveBeenCalled();
  });
  it("posts both payment legs with the selected accounts and prevents a stale confirmation after a company switch", async () => {
    const onChanged = vi.fn().mockResolvedValue(undefined);
    const ui = harness(
      <RetailSackPayments
        canApproveInFactory
        data={reconciliation}
        companyId={7}
        sackId={8}
        disabled={false}
        onChanged={onChanged}
      />
    );
    fireEvent.click(screen.getByText("Record a payment"));
    fireEvent.change(screen.getByLabelText("Paid from Retail"), { target: { value: "bank:4" } });
    fireEvent.change(screen.getByLabelText("Received by Factory"), { target: { value: "cash:9" } });
    fireEvent.change(screen.getByLabelText("Transfer reference"), { target: { value: "BANK-12345" } });
    fireEvent.change(screen.getByLabelText("Evidence of payment and receipt"), {
      target: { value: "Both banks confirmed" },
    });
    fireEvent.change(screen.getByPlaceholderText("Amount to apply"), { target: { value: "20.01" } });
    expect((screen.getByRole("button", { name: "Record USD 20.01" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByPlaceholderText("Amount to apply"), { target: { value: "4.34" } });
    const finish = pendingConfirm();
    fireEvent.click(screen.getByRole("button", { name: "Record USD 4.34" }));
    beginCompanyCacheTransition();
    activateCompanyCacheScope(9);
    mocks.selected = { id: 9, role: "Owner", assignedLocationId: null };
    ui.rerender(
      <RetailSackPayments
        canApproveInFactory
        data={reconciliation}
        companyId={7}
        sackId={8}
        disabled={false}
        onChanged={onChanged}
      />
    );
    await finish();
    expect(mocks.api).not.toHaveBeenCalled();
    activateCompanyCacheScope(7);
    mocks.selected = { id: 7, role: "Owner", assignedLocationId: null };
    ui.rerender(
      <RetailSackPayments
        canApproveInFactory
        data={reconciliation}
        companyId={7}
        sackId={8}
        disabled={false}
        onChanged={onChanged}
      />
    );
    mocks.confirm.mockResolvedValue(true);
    fireEvent.click(screen.getByRole("button", { name: "Record USD 4.34" }));
    await waitFor(() =>
      expect(mocks.api).toHaveBeenCalledWith(
        "POST",
        "/api/retail/sack-intake/8/factory-payment",
        expect.objectContaining({
          amount: "4.34",
          retailCash: { id: 4, type: "bank" },
          factoryCash: { id: 9, type: "cash" },
          allocations: [{ receiptId: 8, amount: "4.34" }],
          confirmRetailPayment: true,
          confirmFactoryReceipt: true,
        })
      )
    );
  });
  it("asks only for the date before confirming both payment reversals", async () => {
    const payment = {
      paymentId: 21,
      amount: "4.34",
      paymentDate: "2026-10-20",
      transferReference: "BANK-21",
      reversed: false,
      factoryVoucherId: 22,
      retailVoucherId: 23,
      factoryReversalVoucherId: null,
      retailReversalVoucherId: null,
    };
    const data = { ...reconciliation, settlement: { ...reconciliation.settlement, payments: [payment] } };
    harness(
      <RetailSackPayments
        canApproveInFactory
        data={data}
        companyId={7}
        sackId={8}
        disabled={false}
        onChanged={vi.fn().mockResolvedValue(undefined)}
      />
    );
    mocks.prompt.mockResolvedValue("2026-10-21");
    mocks.confirm.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const button = screen.getByRole("button", { name: /reverse payment/i });
    fireEvent.click(button);
    await waitFor(() => expect(mocks.confirm).toHaveBeenCalledTimes(1));
    expect(mocks.api).not.toHaveBeenCalled();
    fireEvent.click(button);
    await waitFor(() =>
      expect(mocks.api).toHaveBeenCalledWith(
        "POST",
        "/api/retail/sack-intake/8/factory-payment/21/reverse",
        expect.objectContaining({
          reversalDate: "2026-10-21",
          reason: "Reverse paired sack payment #21",
          confirmRetailReversal: true,
          confirmFactoryReversal: true,
        })
      )
    );
    expect(mocks.prompt).toHaveBeenCalledTimes(2);
  });
  it("requires a fresh whole-dispatch review and hides the action on a role change", async () => {
    mocks.get.mockResolvedValue(review);
    const component = () => <RetailSackTripCorrection companyId={7} sackId={8} disabled={false} />;
    const ui = harness(component());
    fireEvent.click(screen.getByRole("button", { name: "Review Factory trip reversal" }));
    await screen.findByText(/combined invoice/);
    const finish = pendingConfirm();
    fireEvent.click(screen.getByRole("button", { name: "Reverse whole dispatch" }));
    await waitFor(() => expect(mocks.confirm).toHaveBeenCalled());
    act(() => {
      ui.client.setQueryData(["retail-sack-trip-correction", 7, 8], {
        ...review,
        reviewFingerprint: "review-2",
        blockers: ["A payment was recorded"],
      });
    });
    await screen.findByRole("alert");
    expect(mocks.prompt).not.toHaveBeenCalled();
    expect(mocks.confirm.mock.calls[0][0].requirePhrase).toBeUndefined();
    await finish();
    expect(mocks.api).not.toHaveBeenCalled();
    expect((screen.getByRole("button", { name: "Reverse whole dispatch" }) as HTMLButtonElement).disabled).toBe(true);
    act(() => {
      ui.client.setQueryData(["retail-sack-trip-correction", 7, 8], { ...review, reviewFingerprint: "review-3" });
    });
    await waitFor(() =>
      expect((screen.getByRole("button", { name: "Reverse whole dispatch" }) as HTMLButtonElement).disabled).toBe(false)
    );
    mocks.confirm.mockResolvedValue(true);
    fireEvent.click(screen.getByRole("button", { name: "Reverse whole dispatch" }));
    await waitFor(() =>
      expect(mocks.api).toHaveBeenCalledWith(
        "POST",
        "/api/retail/sack-intake/8/factory-correction",
        expect.objectContaining({
          reviewFingerprint: "review-3",
          reason: "Reverse Factory dispatch #44 and linked Retail receipts",
          confirmAllReceipts: true,
          confirmFactoryReversal: true,
        })
      )
    );
    mocks.selected = { id: 7, role: "Admin", assignedLocationId: null };
    ui.rerender(component());
    expect(screen.queryByRole("button", { name: "Review Factory trip reversal" })).toBeNull();
  });
});
