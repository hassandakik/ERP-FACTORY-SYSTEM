/**
 * The Properties container keeps the linked-PO, freight, receiving and
 * cancellation workflow embedded, exercised:
 *  - the container panel embeds the editor and the lifecycle for this
 *    container only when this Properties company is the trade's source, and
 *    moves to the lifecycle once the trade is closed;
 *  - the container header hides offload, sale, pricing import and delete for a
 *    Properties container;
 *  - the embedded editor reads only this container's linked trades and uses the
 *    shared-charge confirm and revise endpoints;
 *  - the embedded lifecycle receives at the destination's verified inventory
 *    account (never a manual choice) and cancels through the protected endpoint.
 */
import React from "react";
import { act, cleanup, render, renderHook, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  company: { id: 9, companyType: "properties", role: "Owner" } as Record<string, unknown>,
  apiRequest: vi.fn(),
  responses: new Map<string, unknown>(),
  embedded: [] as Array<{ name: string; props: Record<string, unknown> }>,
}));
vi.mock("@/contexts/CompanyContext", () => ({
  useCompany: () => ({ selectedCompany: mocks.company, isLoading: false }),
  useOptionalCompany: () => ({ selectedCompany: mocks.company }),
}));
vi.mock("@/contexts/ApplicationLanguageContext", () => ({
  useApplicationLanguageCode: () => "en",
  useApplicationLanguage: () => ({ language: "en", t: (text: string) => text }),
  useOptionalApplicationLanguage: () => null,
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/lib/queryClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/queryClient")>()),
  apiRequest: mocks.apiRequest,
}));
vi.mock("@/pages/intercompany/LinkedTradesEditor", () => ({
  LinkedTradesEditorContent: (props: Record<string, unknown>) => {
    mocks.embedded.push({ name: "editor", props });
    return <div data-testid="embedded-editor" />;
  },
}));
vi.mock("@/pages/intercompany/IntercompanyLifecycle", () => ({
  IntercompanyLifecycleContent: (props: Record<string, unknown>) => {
    mocks.embedded.push({ name: "lifecycle", props });
    return <div data-testid="embedded-lifecycle" />;
  },
}));
vi.mock("@/components/ui/dropdown-menu", () => ({
  DropdownMenu: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DropdownMenuTrigger: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DropdownMenuContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DropdownMenuSeparator: () => <hr />,
  DropdownMenuItem: ({ children, ...props }: { children: React.ReactNode }) => (
    <button type="button" {...props}>
      {children}
    </button>
  ),
}));

import PropertiesIntercompanyContainerWorkflow from "@/pages/containerdetail/PropertiesIntercompanyContainerWorkflow";
import { ContainerErpHeader } from "@/pages/containerdetail/components/ContainerErpHeader";
import type {
  ContainerDetailErpViewModel,
  ContainerErpView,
} from "@/pages/containerdetail/components/ContainerDetailErpViewModel";

const LIFECYCLE = "/api/intercompany-container-trading/lifecycle";

beforeEach(() => {
  mocks.embedded.length = 0;
  mocks.responses.clear();
  mocks.apiRequest.mockReset().mockImplementation(async () => ({ json: async () => ({ invoiceId: 31 }) }));
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const body = mocks.responses.get(url);
      return { ok: body !== undefined, json: async () => body ?? { message: "missing" } };
    })
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function trade(overrides: Record<string, unknown> = {}) {
  return {
    tradeId: 11,
    physicalContainerId: 5,
    relationshipId: 1,
    sourceCompanyId: 9,
    destinationCompanyId: 24,
    version: 2,
    state: "active",
    containerNumber: "MSCU1",
    physicalStatus: "OTW",
    landedCost: "100.00",
    received: null,
    canceled: null,
    hasSharedInvoices: false,
    pendingSharedAllocation: false,
    accountingNetted: true,
    ...overrides,
  };
}

const client = () => new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });

describe("Properties container panel", () => {
  const mount = (containerId = 5) =>
    render(
      <QueryClientProvider client={client()}>
        <Router hook={memoryLocation({ path: `/properties/containers/${containerId}` }).hook}>
          <PropertiesIntercompanyContainerWorkflow containerId={containerId} />
        </Router>
      </QueryClientProvider>
    );

  it("embeds the editor and lifecycle for this container when this company is the source", async () => {
    mocks.company = { id: 9, companyType: "properties", role: "Owner" };
    mocks.responses.set(LIFECYCLE, {
      trades: [
        trade({ sourceCompanyId: 77, landedCost: "999" }),
        trade(),
        trade({ tradeId: 12, physicalContainerId: 6 }),
      ],
    });
    mount();
    expect(await screen.findByTestId("properties-trade-summary")).toHaveTextContent("#24");
    expect(screen.getByTestId("properties-trade-summary")).toHaveTextContent("100.00 USD");
    expect(await screen.findByTestId("embedded-editor")).toBeInTheDocument();
    expect(mocks.embedded.find((entry) => entry.name === "editor")?.props).toEqual({
      physicalContainerId: 5,
      embedded: true,
    });
  });

  it("opens the lifecycle and locks the editor once the trade is received", async () => {
    mocks.company = { id: 9, companyType: "properties", role: "Owner" };
    mocks.responses.set(LIFECYCLE, { trades: [trade({ received: { id: 1, date: "2026-06-20" } })] });
    mount();
    expect(await screen.findByTestId("embedded-lifecycle")).toBeInTheDocument();
    expect(screen.getByTestId("tab-properties-linked-po")).toBeDisabled();
    expect(screen.queryByTestId("embedded-editor")).not.toBeInTheDocument();
    expect(mocks.embedded.find((entry) => entry.name === "lifecycle")?.props).toEqual({
      physicalContainerId: 5,
      embedded: true,
    });
  });

  it("shows an unlinked container message without exposing PO Import, and preserves role and company restrictions", async () => {
    mocks.company = { id: 9, companyType: "properties", role: "Owner" };
    mocks.responses.set(LIFECYCLE, { trades: [] });
    mount();
    expect(await screen.findByTestId("properties-no-linked-trade")).toHaveTextContent(
      "No intercompany trade is linked"
    );
    expect(screen.queryByRole("button", { name: "Import PO" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Import PO" })).not.toBeInTheDocument();
    cleanup();

    mocks.company = { id: 9, companyType: "properties", role: "View Only" };
    mount();
    expect(screen.getByTestId("properties-container-intercompany")).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledTimes(1);
    cleanup();

    mocks.company = { id: 24, companyType: "erp", role: "Owner" };
    const { container } = mount();
    expect(container).toBeEmptyDOMElement();
  });
});

type HeaderMutations = "syncVoucherMutation" | "reverseOffloadMutation" | "deleteContainerMutation";
/** The header's model with plain fields and spies, and only the mutation state the header reads. */
type HeaderModelDouble = Partial<Omit<ContainerDetailErpViewModel, HeaderMutations>> & {
  syncVoucherMutation: Pick<ContainerDetailErpViewModel["syncVoucherMutation"], "mutate" | "isPending">;
  reverseOffloadMutation: Pick<ContainerDetailErpViewModel["reverseOffloadMutation"], "mutate" | "isPending">;
  deleteContainerMutation: Pick<ContainerDetailErpViewModel["deleteContainerMutation"], "isPending">;
};

describe("container header actions", () => {
  const header = (isPropertiesContainer: boolean, linked = false, received = false) => {
    const m: HeaderModelDouble = {
      isPropertiesContainer,
      linkedTrade: linked
        ? {
            id: 11,
            version: 2,
            sourceCompanyId: 9,
            destinationCompanyId: 24,
            destinationView: !isPropertiesContainer,
            destinationPoId: 5,
            received: received ? { id: 8, postingDate: "2026-06-20", locationId: 3 } : null,
          }
        : undefined,
      canChangeExistingRecords: true,
      isDeveloper: true,
      containerSale: undefined,
      canCreate: () => true,
      backUrl: isPropertiesContainer ? "/properties/containers" : "/containers",
      containerId: "5",
      formatDisplayDate: (value: string | Date) => String(value),
      setLocation: vi.fn(),
      syncVoucherMutation: { mutate: vi.fn(), isPending: false },
      reverseOffloadMutation: { mutate: vi.fn(), isPending: false },
      deleteContainerMutation: { isPending: false },
      handleDeleteContainer: vi.fn(),
      setShowSellDialog: vi.fn(),
      setShowOffloadDialog: vi.fn(),
      setPendingDelete: vi.fn(),
      handleExportContainer: vi.fn(),
      handleExportContainerNoCost: vi.fn(),
      handlePrint: vi.fn(),
      setPriceImportPreview: vi.fn(),
      setPriceImportError: vi.fn(),
      setShowPriceImportDialog: vi.fn(),
    };
    const v = {
      container: { id: 5, containerNumber: "MSCU1", status: received ? "OFFLOADED" : "OTW", importDate: "2026-06-01" },
    };
    render(
      <Router hook={memoryLocation({ path: "/containers/5" }).hook}>
        <ContainerErpHeader
          m={m as ContainerDetailErpViewModel}
          v={v as ContainerErpView}
          containerData={{} as React.ComponentProps<typeof ContainerErpHeader>["containerData"]}
        />
      </Router>
    );
  };
  const editActions = [
    "button-sync-voucher",
    "button-sell-container",
    "button-offload-container",
    "button-import-pricing",
    "button-delete-container",
  ];

  it("keeps the record-changing actions for an ERP container", () => {
    header(false);
    for (const id of editActions) expect(screen.getByTestId(id), id).toBeInTheDocument();
  });

  it("retains the normal initial offload action for a linked ERP container but not destructive legacy actions", () => {
    header(false, true);
    expect(screen.getByTestId("button-offload-container")).toBeInTheDocument();
    for (const id of editActions.filter((id) => id !== "button-offload-container"))
      expect(screen.queryByTestId(id)).not.toBeInTheDocument();
  });
  it("does not offer duplicate receipt or legacy offload edits after a linked receipt", () => {
    header(false, true, true);
    expect(screen.queryByTestId("button-offload-container")).not.toBeInTheDocument();
    expect(screen.queryByTestId("button-edit-offload")).not.toBeInTheDocument();
    expect(screen.queryByTestId("button-reverse-offload")).not.toBeInTheDocument();
    expect(screen.getByText("Received 2026-06-20")).toBeInTheDocument();
  });

  it("hides them for a Properties container, whose changes go through the linked workflow", () => {
    header(true);
    for (const id of editActions) expect(screen.queryByTestId(id), id).not.toBeInTheDocument();
    expect(screen.getByTestId("button-verify-container")).toBeInTheDocument();
  });
});

describe("embedded editor and lifecycle", () => {
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client()}>{children}</QueryClientProvider>
  );

  it("reads only this container's linked trades and uses the shared-charge confirm and revise endpoints", async () => {
    mocks.company = { id: 9, companyType: "properties", role: "Owner" };
    const { useLinkedTradesEditorContentState } =
      await import("@/pages/intercompany/useLinkedTradesEditorContentState");
    const BASE = "/api/intercompany-container-trading";
    mocks.responses.set(`${BASE}/linked-trades?physicalContainerId=5`, {
      trades: [
        { tradeId: 11, physicalContainerId: 5, version: 2 },
        { tradeId: 12, physicalContainerId: 6, version: 1 },
      ],
    });
    mocks.responses.set(`${BASE}/linked-trades/11`, { lines: [] });
    mocks.responses.set(`${BASE}/shared-charges/31`, {
      invoiceId: 31,
      version: 4,
      allocations: [{ tradeId: 11, expectedVersion: 3, amount: "20.00" }],
    });
    const { result } = renderHook(() => useLinkedTradesEditorContentState({ physicalContainerId: 5, embedded: true }), {
      wrapper,
    });
    await waitFor(() => expect(result.current.selected).toBe(11));
    expect(result.current.editTrades.map((row: { tradeId: number }) => row.tradeId)).toEqual([11]);

    act(() => {
      result.current.setInvoiceKey("INV-7");
      result.current.setInvoiceEvidence("Carrier invoice 7");
      result.current.setFreightCreditor("88");
      result.current.setFace("20.00");
      result.current.setProposal({
        faceAmount: "20.00",
        allocations: [{ tradeId: 11, containerNumber: "MSCU1", expectedVersion: 2, suggestedAmount: "20.00" }],
      });
      result.current.setManual({ 11: "20.00" });
    });
    act(() => result.current.confirmMutation.mutate());
    await waitFor(() => expect(result.current.invoice.data?.invoiceId).toBe(31));
    expect(mocks.apiRequest).toHaveBeenCalledWith(
      "POST",
      `${BASE}/shared-charges/confirm`,
      expect.objectContaining({
        invoiceKey: "INV-7",
        creditorAccountId: 88,
        faceAmount: "20.00",
        allocations: [{ tradeId: 11, expectedVersion: 2, amount: "20.00" }],
      })
    );
    act(() => result.current.reallocateMutation.mutate());
    await waitFor(() =>
      expect(mocks.apiRequest).toHaveBeenCalledWith(
        "PATCH",
        `${BASE}/shared-charges/31`,
        expect.objectContaining({ expectedInvoiceVersion: 4 })
      )
    );
  });

  it("receives at the destination's verified inventory account and cancels through the protected endpoint", async () => {
    mocks.company = { id: 9, companyType: "properties", role: "Owner" };
    const { useIntercompanyLifecycleContentState } =
      await import("@/pages/intercompany/useIntercompanyLifecycleContentState");
    mocks.responses.set(LIFECYCLE, {
      trades: [trade(), trade({ tradeId: 12, physicalContainerId: 6 })],
      locations: [],
      inventoryAccounts: [{ id: 99, name: "Other inventory" }],
    });
    mocks.responses.set(`${LIFECYCLE}/11/receiving-options`, {
      destinationCompanyId: 24,
      locations: [{ id: 3, name: "ERP Yard" }],
      inventoryAccountId: 44,
      inventoryAccountStatus: "ready",
    });
    const { result } = renderHook(
      () => useIntercompanyLifecycleContentState({ physicalContainerId: 5, embedded: true }),
      {
        wrapper,
      }
    );
    await waitFor(() => expect(result.current.receivingOptions.data?.inventoryAccountId).toBe(44));
    expect(result.current.visibleTrades.map((row: { tradeId: number }) => row.tradeId)).toEqual([11]);
    act(() => {
      result.current.setLocationId("3");
      result.current.setEvidence("Gate pass 4411 signed");
      result.current.setArrivalVerified(true);
      result.current.setCostVerified(true);
    });
    expect(result.current.canReceive).toBe(true);
    act(() => result.current.receive.mutate());
    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalled());
    expect(mocks.apiRequest).toHaveBeenCalledWith(
      "POST",
      `${LIFECYCLE}/11/receive`,
      expect.objectContaining({
        expectedVersion: 2,
        locationId: 3,
        inventoryAccountId: 44,
        arrivalEvidence: "Gate pass 4411 signed",
        reason: "Receive linked trade into destination inventory",
        confirmPhysicalArrival: true,
        confirmNoAdditionalUnpostedCharges: true,
      })
    );

    mocks.apiRequest.mockClear();
    act(() => result.current.setSelectedTradeId(11));
    act(() => {
      result.current.setEvidence("Shipment returned at origin");
      result.current.setGoodsNotReceived(true);
      result.current.setCashUnchanged(true);
    });
    expect(result.current.canCancel).toBe(true);
    act(() => result.current.cancel.mutate());
    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalled());
    expect(mocks.apiRequest).toHaveBeenCalledWith(
      "POST",
      `${LIFECYCLE}/11/cancel`,
      expect.objectContaining({
        expectedVersion: 2,
        sharedChargeDecision: "none",
        reason: "Cancel unreceived linked trade",
        cancellationEvidence: "Shipment returned at origin",
        confirmGoodsNotReceived: true,
        confirmNoRealCashReversal: true,
      })
    );
  });

  it("cannot receive without a verified destination inventory account", async () => {
    mocks.company = { id: 9, companyType: "properties", role: "Owner" };
    const { useIntercompanyLifecycleContentState } =
      await import("@/pages/intercompany/useIntercompanyLifecycleContentState");
    mocks.responses.set(LIFECYCLE, { trades: [trade()], locations: [], inventoryAccounts: [] });
    mocks.responses.set(`${LIFECYCLE}/11/receiving-options`, {
      destinationCompanyId: 24,
      locations: [{ id: 3, name: "ERP Yard" }],
      inventoryAccountId: null,
      inventoryAccountStatus: "missing",
    });
    const { result } = renderHook(
      () => useIntercompanyLifecycleContentState({ physicalContainerId: 5, embedded: true }),
      {
        wrapper,
      }
    );
    await waitFor(() => expect(result.current.receivingOptions.data).toBeDefined());
    act(() => {
      result.current.setLocationId("3");
      result.current.setEvidence("Gate pass 4411 signed");
      result.current.setArrivalVerified(true);
      result.current.setCostVerified(true);
    });
    expect(result.current.canReceive).toBe(false);
  });
});
