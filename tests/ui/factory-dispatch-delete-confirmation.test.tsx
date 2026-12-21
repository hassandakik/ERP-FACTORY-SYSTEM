/**
 * Delete Dispatch, exercised with the real dispatch state and dialog: only a
 * supervisor may delete, the confirmation needs only an explicit click, the open trip is soft-cancelled through its /cancel endpoint
 * with a standard audit reason and the screen returns to the trip list; a trip
 * that is no longer open is never sent.
 */
import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  apiRequest: vi.fn(async () => ({ json: async () => ({ success: true, removedScans: 2 }) })),
  navigate: vi.fn(),
  toast: vi.fn(),
}));
vi.mock("wouter", async (importOriginal) => ({
  ...(await importOriginal<typeof import("wouter")>()),
  useParams: () => ({ orderId: "7", dispatchId: "11" }),
  useLocation: () => ["/factory/sales/loading/dispatch/7/trips/11", mocks.navigate],
}));
vi.mock("@/lib/queryClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/queryClient")>()),
  apiRequest: mocks.apiRequest,
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: mocks.toast }) }));
vi.mock("@/contexts/DateFormatContext", () => ({
  useDateFormat: () => ({ formatDisplayDateTime: (value: unknown) => String(value) }),
}));

import { useFactoryLoadingDispatchState } from "@/pages/factory/loading-dispatch/FactoryLoadingDispatchStateAndTripRows";
import { FactoryLoadingDispatchDialogSection } from "@/pages/factory/loading-dispatch/FactoryLoadingDispatchPageHeaderSection";
import { tripPath } from "@/pages/factory/loading-dispatch/FactoryLoadingDispatchTripEditor";

const LIST = "/api/factory/customer-orders/7/loading-dispatches";

function Harness() {
  const state = useFactoryLoadingDispatchState();
  return (
    <>
      <span data-testid="can-delete">{String(state.canDeleteDispatch)}</span>
      <button onClick={() => state.setDeleteOpen(true)}>open delete</button>
      <button onClick={() => state.deleteMutation.mutate("forced")}>force delete</button>
      <FactoryLoadingDispatchDialogSection {...state} />
    </>
  );
}

function mount(role: string, status = "OPEN") {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity, queryFn: () => new Promise(() => undefined) } },
  });
  const trip = { id: 11, dispatchNumber: 2, status, scannedBales: 2, scannedWeightKg: 40 };
  client.setQueryData(["/api/auth/me"], { currentCompanyId: 1, role });
  client.setQueryData([LIST, 1], { dispatches: [trip] });
  client.setQueryData(["/api/factory/customer-orders/7", 1], { id: 7, status: "LOADING", bales: [] });
  client.setQueryData([`${LIST}/11`, 1], trip);
  render(
    <QueryClientProvider client={client}>
      <Harness />
    </QueryClientProvider>
  );
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("Delete Dispatch confirmation", () => {
  it("soft-cancels an open trip with a single confirmation and returns to the trip list", async () => {
    mount("Admin");
    expect(screen.getByTestId("can-delete")).toHaveTextContent("true");
    fireEvent.click(screen.getByText("open delete"));
    expect(await screen.findByText("Delete Dispatch #2?")).toBeInTheDocument();
    const confirm = screen.getByTestId("button-confirm-delete-dispatch");
    expect(confirm).toBeEnabled();
    expect(screen.queryByTestId("input-delete-dispatch-reason")).not.toBeInTheDocument();
    fireEvent.click(confirm);
    await waitFor(() =>
      expect(mocks.apiRequest).toHaveBeenCalledWith("POST", `${LIST}/11/cancel`, {
        reason: "Dispatch deletion confirmed by the operator",
      })
    );
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith(tripPath(7)));
    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Dispatch deleted" }));
  });

  it("cancels without sending any write", async () => {
    mount("Admin");
    fireEvent.click(screen.getByText("open delete"));
    await screen.findByText("Delete Dispatch #2?");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(mocks.apiRequest).not.toHaveBeenCalled();
  });

  it("does not let other roles delete, and never sends a trip that is no longer open", async () => {
    mount("Manager");
    expect(screen.getByTestId("can-delete")).toHaveTextContent("false");
    cleanup();

    mount("Admin", "CLOSED");
    await act(async () => {
      fireEvent.click(screen.getByText("force delete"));
    });
    await waitFor(() =>
      expect(mocks.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Could not delete dispatch",
          description: "Only an open dispatch can be deleted",
        })
      )
    );
    expect(mocks.apiRequest).not.toHaveBeenCalled();
  });
});
