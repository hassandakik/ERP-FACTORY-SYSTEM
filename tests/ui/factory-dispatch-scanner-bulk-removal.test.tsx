/**
 * Bulk removal of verified dispatch scans, exercised on the scanner: a
 * supervisor can select every filtered scan or delete them all, each through a
 * confirmation that requires no typed reason and warns
 * when scans outside the current filter are included; the request names the
 * exact selected scan ids (or all). Other roles get no bulk controls.
 */
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  apiRequest: vi.fn(async () => ({ json: async () => ({ count: 2 }) })),
  toast: vi.fn(),
}));
vi.mock("@/lib/queryClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/queryClient")>()),
  apiRequest: mocks.apiRequest,
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: mocks.toast }) }));
vi.mock("@/contexts/DateFormatContext", () => ({
  useDateFormat: () => ({ formatDisplayDateTime: (value: unknown) => String(value) }),
}));
vi.mock("@/components/MobileBarcodeScanner", () => ({ MobileBarcodeScanner: () => null }));

import FactoryLoadingDispatchScanner from "@/pages/factory/loading-dispatch/FactoryLoadingDispatchScanner";

const scan = (id: number, reference: string, articleCode: string) => ({
  id,
  dispatchId: 9,
  orderId: 5,
  baleId: id,
  baleReference: reference,
  articleCode,
  productName: "Rags",
  weightKg: 20,
  scannedByUsername: "loader",
  scannedAt: "2026-06-01T10:00:00.000Z",
  removedAt: null,
  stillInLoading: true,
});

const history = {
  orderId: 5,
  dispatchId: 9,
  status: "OPEN",
  activeCount: 3,
  activeWeightKg: 60,
  scans: [scan(101, "REF-A1", "ART-A"), scan(102, "REF-A2", "ART-A"), scan(103, "REF-B1", "ART-B")],
};

function mount(role: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <FactoryLoadingDispatchScanner
        orderId={5}
        dispatchId={9}
        companyId={1}
        status="OPEN"
        role={role}
        onChanged={vi.fn()}
      />
    </QueryClientProvider>
  );
}

const SCANS = "/api/factory/customer-orders/5/loading-dispatches/9/scans";

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, json: async () => history }) as Response)
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("dispatch scanner bulk removal", () => {
  it("deletes exactly the filtered selection after a single confirmation", async () => {
    mount("Admin");
    fireEvent.change(await screen.findByTestId("input-search-dispatch-scans"), { target: { value: "art-a" } });
    const selectFiltered = await screen.findByTestId("button-select-filtered-dispatch-scans");
    expect(selectFiltered).toHaveTextContent("Select all filtered (2)");
    fireEvent.click(selectFiltered);
    fireEvent.click(screen.getByTestId("button-delete-selected-dispatch-scans"));

    expect(await screen.findByText("Delete selected verified scans?")).toBeInTheDocument();
    const confirm = screen.getByTestId("button-confirm-bulk-dispatch-removal");
    expect(confirm).toBeEnabled();
    expect(screen.queryByTestId("input-bulk-dispatch-removal-reason")).not.toBeInTheDocument();
    fireEvent.click(confirm);
    await waitFor(() =>
      expect(mocks.apiRequest).toHaveBeenCalledWith("POST", `${SCANS}/bulk-remove`, {
        reason: "Removal of selected dispatch scans confirmed by the operator",
        scanIds: ["101", "102"],
      })
    );
    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: "2 scans removed" }));
  });

  it("deletes all scans, warning that hidden and filtered ones are included", async () => {
    mount("Owner");
    fireEvent.change(await screen.findByTestId("input-search-dispatch-scans"), { target: { value: "REF-B" } });
    const deleteAll = await screen.findByTestId("button-delete-all-dispatch-scans");
    expect(deleteAll).toHaveTextContent("Delete all (3)");
    fireEvent.click(deleteAll);
    expect(
      await screen.findByText(/removes all 3 active scans .* including scans not currently visible or filtered/)
    ).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("button-confirm-bulk-dispatch-removal"));
    await waitFor(() =>
      expect(mocks.apiRequest).toHaveBeenCalledWith("POST", `${SCANS}/bulk-remove`, {
        reason: "Removal of all dispatch scans confirmed by the operator",
        all: true,
      })
    );
  });

  it("cancels bulk removal without sending a write", async () => {
    mount("Admin");
    fireEvent.click(await screen.findByTestId("button-delete-all-dispatch-scans"));
    await screen.findByText("Delete all verified scans?");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(mocks.apiRequest).not.toHaveBeenCalled();
  });

  it("offers no bulk removal to roles that cannot correct scans", async () => {
    mount("Manager");
    await screen.findByTestId("input-search-dispatch-scans");
    expect(screen.queryByTestId("dispatch-bulk-scan-controls")).not.toBeInTheDocument();
  });
});
