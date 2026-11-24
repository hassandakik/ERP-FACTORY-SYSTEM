import { createElement, type ReactNode } from "react";
import { renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  refreshRealtimeSessionScope,
  resetWsInvalidationManagerForTests,
  useWsInvalidation,
} from "@/hooks/use-ws-invalidation";

describe("shared realtime socket recovery paths", () => {
  let sockets: FakeSocket[];
  let online: boolean;

  class FakeSocket {
    onopen: (() => void) | null = null;
    onmessage: ((event: { data: string }) => void) | null = null;
    onclose: (() => void) | null = null;
    onerror: (() => void) | null = null;
    send = vi.fn();
    close = vi.fn();

    constructor() {
      sockets.push(this);
    }
  }

  function wrapper(client: QueryClient) {
    return ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client }, children);
  }

  function mountWithSpy() {
    const client = new QueryClient();
    const invalidate = vi.spyOn(client, "invalidateQueries").mockResolvedValue(undefined);
    renderHook(() => useWsInvalidation(), { wrapper: wrapper(client) });
    return invalidate;
  }

  beforeEach(() => {
    vi.useFakeTimers();
    sockets = [];
    online = true;
    resetWsInvalidationManagerForTests();
    vi.stubGlobal("WebSocket", FakeSocket);
    vi.spyOn(window.navigator, "onLine", "get").mockImplementation(() => online);
  });

  afterEach(() => {
    resetWsInvalidationManagerForTests();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    delete document.documentElement.dataset.realtimeStatus;
  });

  it("closes the shared socket when the transport reports an error", () => {
    mountWithSpy();
    expect(sockets).toHaveLength(1);

    sockets[0].onerror?.();

    expect(sockets[0].close).toHaveBeenCalledTimes(1);
  });

  it("waits for the offline probe after losing a socket that never connected, then catches up once online", () => {
    const invalidate = mountWithSpy();
    sockets[0].onclose?.();
    expect(document.documentElement.dataset.realtimeStatus).toBe("disconnected");

    online = false;
    window.dispatchEvent(new Event("offline"));
    expect(document.documentElement.dataset.realtimeStatus).toBe("disconnected");

    // The ordinary reconnect delay has been replaced by the offline probe.
    vi.advanceTimersByTime(29_000);
    expect(sockets).toHaveLength(1);

    online = true;
    window.dispatchEvent(new Event("online"));
    expect(sockets).toHaveLength(2);

    sockets[1].onopen?.();
    expect(invalidate).toHaveBeenCalledTimes(1);
  });

  it("defers the catch-up refresh of a hidden tab until it becomes visible", () => {
    const invalidate = mountWithSpy();
    sockets[0].onopen?.();
    expect(invalidate).not.toHaveBeenCalled();

    refreshRealtimeSessionScope();
    expect(sockets).toHaveLength(2);

    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    sockets[1].onopen?.();
    expect(invalidate).not.toHaveBeenCalled();

    visibility.mockReturnValue("visible");
    document.dispatchEvent(new Event("visibilitychange"));
    expect(invalidate).toHaveBeenCalledTimes(1);
  });
});
