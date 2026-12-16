/**
 * Proforma pickers load the line-free summary list, and fetch one proforma's
 * lines only once the dialog is open and a proforma is chosen. The server side
 * of the summary profile is covered by tests/factory-customer-proforma-crud-coverage.test.ts.
 */
import React from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/contexts/CompanyContext", () => ({ useCompany: () => ({ selectedCompany: { id: 1 } }) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/contexts/AppModeContext", () => ({ useAppMode: () => "factory" }));
vi.mock("@/lib/factoryApi", () => ({ getApiRequest: () => vi.fn() }));
vi.mock("@/hooks/use-escape-to-parent", () => ({ useEscapeToParent: () => undefined }));
vi.mock("wouter", () => ({ useParams: () => ({ id: "77" }), useLocation: () => ["/", vi.fn()] }));
vi.mock("@/contexts/DateFormatContext", () => ({
  useDateFormat: () => ({
    formatDate: (value: unknown) => String(value),
    formatDisplayDate: (value: unknown) => String(value),
  }),
}));
vi.mock("@/hooks/useExistingRecordChangeAccess", () => ({
  useExistingRecordChangeAccess: () => ({ canCreate: () => true, canChange: () => true, canDelete: () => true }),
}));

import { useFactoryInvoiceDetailLookups } from "@/pages/factory/factoryinvoicedetail/useFactoryInvoiceDetailLookups";
import { useFactoryPendingInvoiceVerifyFormState } from "@/pages/factory/factorypendinginvoiceverify/useFactoryPendingInvoiceVerifyFormState";
import { useFactoryPendingLoadingsData } from "@/pages/factory/pendingloadings/useFactoryPendingLoadingsData";
import type { PendingLoad } from "@/pages/factory/pendingloadings/FactoryPendingLoadingsTypes";

const fetchMock = vi.fn(async (url: string) => {
  const body =
    url.startsWith("/api/factory/customer-orders/77") && !url.includes("verification")
      ? { id: 77, customerId: 5, proformaIdUsed: null, bales: [], lines: [] }
      : url.includes("customer-proformas?")
        ? [{ id: 9, name: "PF-9", lineCount: 2, lines: [] }]
        : url.includes("customer-proformas/")
          ? { id: 9, name: "PF-9", lines: [{ articleCode: "A1", pricePerBale: "10" }] }
          : {};
  return { ok: true, json: async () => body } as Response;
});

function wrapper({ children }: { children: React.ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

const proformaUrls = () =>
  fetchMock.mock.calls.map(([url]) => String(url)).filter((url) => url.includes("/api/factory/customer-proformas"));

beforeEach(() => {
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("invoice detail proforma picker", () => {
  it("loads nothing while closed, the summary when opened, and one proforma's lines once chosen", async () => {
    const order = { customerId: 5 } as Parameters<typeof useFactoryInvoiceDetailLookups>[0]["order"];
    const { result, rerender } = renderHook(
      (props: { open: boolean; selected: string }) =>
        useFactoryInvoiceDetailLookups({ order, showProformaDialog: props.open, selectedProformaId: props.selected }),
      { wrapper, initialProps: { open: false, selected: "" } }
    );
    await act(async () => undefined);
    expect(proformaUrls()).toEqual([]);

    rerender({ open: true, selected: "" });
    await waitFor(() => expect(result.current.proformas).toHaveLength(1));
    expect(proformaUrls()).toEqual(["/api/factory/customer-proformas?customerId=5&profile=summary"]);

    rerender({ open: true, selected: "9" });
    await waitFor(() => expect(result.current.selectedProforma?.lines).toHaveLength(1));
    expect(proformaUrls()).toEqual([
      "/api/factory/customer-proformas?customerId=5&profile=summary",
      "/api/factory/customer-proformas/9",
    ]);
  });
});

describe("pending invoice verification proforma picker", () => {
  it("loads the summary only when the dialog opens and the chosen proforma's lines after selection", async () => {
    const { result } = renderHook(() => useFactoryPendingInvoiceVerifyFormState(), { wrapper });
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([url]) => String(url) === "/api/factory/customer-orders/77")).toBe(true)
    );
    await act(async () => undefined);
    expect(proformaUrls()).toEqual([]);

    act(() => result.current.setShowProformaDialog(true));
    await waitFor(() =>
      expect(proformaUrls()).toEqual(["/api/factory/customer-proformas?customerId=5&profile=summary"])
    );

    act(() => result.current.setSelectedProformaId("9"));
    await waitFor(() => expect(proformaUrls()).toContain("/api/factory/customer-proformas/9"));
  });
});

describe("pending loadings link-proforma dialog", () => {
  it("lists the customer's proformas through the summary profile only once a loading is being linked", async () => {
    const { result } = renderHook(() => useFactoryPendingLoadingsData(), { wrapper });
    await act(async () => undefined);
    expect(proformaUrls()).toEqual([]);

    act(() => result.current.handleOpenLink({ id: 77, customerId: 5, proformaIdUsed: null } as PendingLoad));
    await waitFor(() =>
      expect(proformaUrls()).toEqual(["/api/factory/customer-proformas?customerId=5&profile=summary"])
    );
  });
});
