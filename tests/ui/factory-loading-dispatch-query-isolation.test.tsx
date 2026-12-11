import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useFactoryLoadingDispatchState } from "@/pages/factory/loading-dispatch/FactoryLoadingDispatchStateAndTripRows";

const route = vi.hoisted(() => ({ dispatchId: undefined as string | undefined }));

vi.mock("wouter", async (importOriginal) => ({
  ...(await importOriginal<typeof import("wouter")>()),
  useLocation: () => ["/", vi.fn()],
  useParams: () => ({ orderId: "259", dispatchId: route.dispatchId }),
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }), toast: vi.fn() }));
vi.mock("@/contexts/DateFormatContext", () => ({
  useDateFormat: () => ({ formatDisplayDateTime: String }),
}));
vi.mock("@/lib/queryClient", () => ({
  apiRequest: vi.fn(),
  queryClient: { invalidateQueries: vi.fn() },
}));

const orderUrl = "/api/factory/customer-orders/259";
const listUrl = orderUrl + "/loading-dispatches";
const companyId = 12;
const trip = { id: 11, orderId: 259, dispatchNumber: 1, status: "OPEN", scannedBales: 0 };
const order = { id: 259, status: "LOADING", bales: [{ id: 1, baleId: 1, weight: "40" }] };

let client: QueryClient | undefined;
afterEach(() => {
  cleanup();
  client?.clear();
  route.dispatchId = undefined;
  vi.unstubAllGlobals();
});

function setup(dispatches: (typeof trip)[]) {
  const list = { orderId: 259, containerNumber: null, dispatches };
  const fetchMock = vi.fn(async (url: string) => {
    const body = url === listUrl ? list : url === orderUrl ? order : url === listUrl + "/11" ? trip : undefined;
    if (body === undefined) throw new Error("Unexpected dispatch request: " + url);
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  });
  vi.stubGlobal("fetch", fetchMock);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client = queryClient;
  queryClient.setQueryData(["/api/auth/me"], { currentCompanyId: companyId, currentRole: "Admin" });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { queryClient, fetchMock, list, ...renderHook(() => useFactoryLoadingDispatchState(), { wrapper }) };
}

describe("dispatch list and detail query isolation", () => {
  it.each([0, 1])("loads and refetches the overview with %i existing trips and no selected trip", async (count) => {
    const { result, queryClient, fetchMock, list } = setup(count ? [trip] : []);
    await waitFor(() => {
      expect(result.current.tripsQuery.isSuccess).toBe(true);
      expect(result.current.orderQuery.isSuccess).toBe(true);
    });
    expect(result.current.selectedTrip).toBeNull();
    expect(result.current.trips).toEqual(list.dispatches);
    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: companyQueryKey(listUrl, companyId) });
    });
    await waitFor(() => expect(result.current.tripsQuery.isSuccess).toBe(true));
    expect(queryClient.getQueryData(companyQueryKey(listUrl, companyId))).toEqual(list);
    expect(fetchMock.mock.calls.filter(([url]) => url === listUrl)).toHaveLength(2);
    expect(fetchMock.mock.calls.every(([url]) => url === listUrl || url === orderUrl)).toBe(true);
    expect(result.current.selectedTrip).toBeNull();
  });

  it("loads the selected detail independently and returns to the overview without corrupting the list", async () => {
    const { result, rerender, queryClient, fetchMock, list } = setup([trip]);
    await waitFor(() => expect(result.current.tripsQuery.isSuccess).toBe(true));
    route.dispatchId = "11";
    rerender();
    await waitFor(() => expect(result.current.selectedQuery.isSuccess).toBe(true));
    expect(result.current.selectedTrip).toEqual(trip);
    expect(queryClient.getQueryData(companyQueryKey(listUrl, companyId))).toEqual(list);
    expect(fetchMock.mock.calls.some(([url]) => url === listUrl + "/11")).toBe(true);
    route.dispatchId = undefined;
    rerender();
    expect(result.current.selectedTrip).toBeNull();
    expect(result.current.trips).toEqual([trip]);
  });
});
