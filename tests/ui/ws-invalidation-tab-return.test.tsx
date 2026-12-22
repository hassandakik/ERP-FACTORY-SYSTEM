import { renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider, type InvalidateQueryFilters, type QueryKey } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { resetWsInvalidationManagerForTests, useWsInvalidation } from "@/hooks/use-ws-invalidation";
import type { RealtimeInvalidationMessage } from "@shared/realtimeInvalidation";

/**
 * What a tab refetches when it comes back into view, and how often other
 * people's Factory work (a bale scan every few seconds) may refresh a screen.
 */
describe("Realtime refresh: returning tabs and busy Factory hours", () => {
  let sockets: FakeSocket[];
  let visibility: DocumentVisibilityState;
  let client: QueryClient;

  class FakeSocket {
    onopen: (() => void) | null = null;
    onmessage: ((event: { data: string }) => void) | null = null;
    onclose: (() => void) | null = null;
    onerror: (() => void) | null = null;
    close = vi.fn();
    send = vi.fn();

    constructor() {
      sockets.push(this);
    }
  }

  function mount() {
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const invalidate = vi.spyOn(client, "invalidateQueries").mockResolvedValue();
    renderHook(() => useWsInvalidation(), { wrapper });
    return invalidate;
  }

  function receive(message: object) {
    sockets[sockets.length - 1].onmessage?.({ data: JSON.stringify(message) });
  }

  function changed(...topics: NonNullable<RealtimeInvalidationMessage["topics"]>) {
    receive({ type: "invalidate", topics });
  }

  function setVisibility(next: DocumentVisibilityState) {
    visibility = next;
    document.dispatchEvent(new Event("visibilitychange"));
  }

  /** Which of `keys` one refresh round would refetch. */
  function refreshed(filters: InvalidateQueryFilters | undefined, ...keys: string[]): string[] {
    return keys.filter((key) => {
      const queryKey: QueryKey = [key];
      const query = client.getQueryCache().build(client, { queryKey });
      return filters?.predicate?.(query);
    });
  }

  beforeEach(() => {
    sockets = [];
    visibility = "visible";
    client = new QueryClient();
    resetWsInvalidationManagerForTests();
    vi.useFakeTimers();
    vi.stubGlobal("WebSocket", FakeSocket);
    vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
  });

  afterEach(() => {
    resetWsInvalidationManagerForTests();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const STOCK = "/api/inventory/summary";
  const VOUCHERS = "/api/vouchers?page=1";
  const ORDERS = "/api/factory/customer-orders";
  const RETAIL = "/api/retail/catalog";

  it("refetches only what changed while the tab was hidden", () => {
    const invalidate = mount();
    setVisibility("hidden");
    changed("inventory");
    changed("accounting");
    setVisibility("visible");

    expect(invalidate).toHaveBeenCalledTimes(1);
    expect(refreshed(invalidate.mock.calls[0][0], STOCK, VOUCHERS, ORDERS, RETAIL)).toEqual([STOCK, VOUCHERS]);
  });

  it("refetches nothing when nothing changed while the tab was hidden", () => {
    const invalidate = mount();
    setVisibility("hidden");
    setVisibility("visible");
    expect(invalidate).not.toHaveBeenCalled();
  });

  it("keeps a change that arrived just before the tab was hidden for the way back", () => {
    const invalidate = mount();
    changed("inventory");
    vi.advanceTimersByTime(100);
    setVisibility("hidden");
    vi.advanceTimersByTime(30_000);
    expect(invalidate).not.toHaveBeenCalled();

    setVisibility("visible");
    expect(invalidate).toHaveBeenCalledTimes(1);
    expect(refreshed(invalidate.mock.calls[0][0], STOCK, VOUCHERS)).toEqual([STOCK]);
  });

  it("refreshes only the chat list and unread count for a message received while hidden", () => {
    const invalidate = mount();
    setVisibility("hidden");
    receive({ type: "message:new", message: { id: 1, senderId: "a", receiverId: "b", message: "hello" } });
    setVisibility("visible");

    expect(invalidate).toHaveBeenCalledTimes(1);
    expect(refreshed(invalidate.mock.calls[0][0], "/api/chat/users", "/api/chat/unread-count", STOCK, ORDERS)).toEqual([
      "/api/chat/users",
      "/api/chat/unread-count",
    ]);
  });

  it("still refetches everything when the connection dropped while hidden", () => {
    const invalidate = mount();
    sockets[0].onopen?.();
    setVisibility("hidden");
    changed("inventory");
    sockets[0].onclose?.();
    vi.advanceTimersByTime(5_000);
    sockets[1].onopen?.();
    expect(invalidate).not.toHaveBeenCalled();

    setVisibility("visible");
    expect(invalidate).toHaveBeenCalledTimes(1);
    expect(refreshed(invalidate.mock.calls[0][0], STOCK, VOUCHERS, ORDERS)).toEqual([STOCK, VOUCHERS, ORDERS]);
  });

  it("shows the first Factory change at once and folds the next ones into one refresh per five seconds", () => {
    const invalidate = mount();
    // A bale scanned every second for eleven seconds.
    for (let second = 0; second < 11; second += 1) {
      changed("factory");
      vi.advanceTimersByTime(1_000);
    }
    vi.advanceTimersByTime(10_000);

    // At 0.4 s, 5.4 s and 10.4 s; the last round includes the last scan.
    expect(invalidate).toHaveBeenCalledTimes(3);
    for (const [filters] of invalidate.mock.calls) expect(refreshed(filters, ORDERS)).toEqual([ORDERS]);
  });

  it("does not hold other changes back with a waiting Factory refresh", () => {
    const invalidate = mount();
    changed("factory");
    vi.advanceTimersByTime(400);
    expect(invalidate).toHaveBeenCalledTimes(1);

    receive({ type: "invalidate", topics: ["factory", "accounting"], locationIds: [3] });
    vi.advanceTimersByTime(400);
    expect(invalidate).toHaveBeenCalledTimes(2);
    expect(refreshed(invalidate.mock.calls[1][0], VOUCHERS, ORDERS)).toEqual([VOUCHERS]);

    vi.advanceTimersByTime(5_000);
    expect(invalidate).toHaveBeenCalledTimes(3);
    expect(refreshed(invalidate.mock.calls[2][0], VOUCHERS, ORDERS)).toEqual([ORDERS]);
  });

  it("shows a waiting Factory refresh right away on the way back to the tab", () => {
    const invalidate = mount();
    changed("factory");
    vi.advanceTimersByTime(400);
    changed("factory");
    vi.advanceTimersByTime(400);
    expect(invalidate).toHaveBeenCalledTimes(1);

    setVisibility("hidden");
    vi.advanceTimersByTime(10_000);
    expect(invalidate).toHaveBeenCalledTimes(1);
    setVisibility("visible");
    expect(invalidate).toHaveBeenCalledTimes(2);
  });
});
