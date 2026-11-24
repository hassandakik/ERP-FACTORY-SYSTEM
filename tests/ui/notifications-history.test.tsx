import React from "react";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useNotificationsCenterState } from "@/components/useNotificationsCenterState";
import type { NotificationItem } from "@/components/useNotificationsCenterStateTypes";
import { installFakeApi, respond, type FakeApi, type FakeRequest } from "./fakeApi";

const session = vi.hoisted(() => ({ companyId: 1, toast: vi.fn() }));

vi.mock("@/contexts/CompanyContext", () => ({
  useCompany: () => ({ selectedCompany: { id: session.companyId, name: `Company ${session.companyId}` } }),
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: session.toast }) }));

function notification(id: number, companyId = 1, isRead = false): NotificationItem {
  return {
    id,
    eventType: "ERP_VOUCHER_POSTED",
    title: `Notification ${id}`,
    message: `Voucher ${id} was posted`,
    entityType: "voucher",
    entityId: id,
    triggeredByUserId: "operator-1",
    triggeredByUsername: "operator",
    companyId,
    companyName: `Company ${companyId}`,
    isRead,
    readAt: isRead ? "2026-11-23T12:00:00.000Z" : null,
    createdAt: "2026-11-23T11:00:00.000Z",
  };
}

function page(rows: NotificationItem[], query: URLSearchParams): NotificationItem[] {
  const before = query.get("beforeId");
  return rows
    .filter((row) => query.get("unread") !== "true" || !row.isRead)
    .filter((row) => before === null || row.id < Number(before))
    .sort((a, b) => b.id - a.id)
    .slice(0, Number(query.get("limit")));
}

let api: FakeApi;
let worker: EventTarget;
let client: QueryClient;
const serviceWorkerDescriptor = Object.getOwnPropertyDescriptor(navigator, "serviceWorker");

function mountHistory() {
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook(() => useNotificationsCenterState(), { wrapper });
}

function listRequests(): FakeRequest[] {
  return api.callsTo("GET", "/api/notifications");
}

function latestQuery(): URLSearchParams {
  return listRequests()[listRequests().length - 1].query;
}

beforeEach(() => {
  session.companyId = 1;
  session.toast.mockReset();
  window.history.replaceState({}, "", "/");
  worker = new EventTarget();
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: worker });
  client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  api = installFakeApi({ onUnhandled: "error" });
  api.get("/api/notifications/unread-count", { count: 62 });
  api.get("/api/intercompany-requests/pending-count", { count: 0 });
});

afterEach(() => {
  cleanup();
  client.clear();
  if (serviceWorkerDescriptor) Object.defineProperty(navigator, "serviceWorker", serviceWorkerDescriptor);
  else Reflect.deleteProperty(navigator, "serviceWorker");
  window.history.replaceState({}, "", "/");
});

describe("notification history", () => {
  it.each([
    { from: "Unread", initialHistory: false, first: 100, second: 70, nextFirst: 200, unread: "false" },
    { from: "History", initialHistory: true, first: 200, second: 72, nextFirst: 100, unread: "true" },
  ])("resets the cursor when switching from $from", async ({ initialHistory, first, second, nextFirst, unread }) => {
    const rows = [
      notification(200, 1, true),
      notification(199, 1, true),
      ...Array.from({ length: 62 }, (_, index) => notification(100 - index)),
    ];
    api.get("/api/notifications", ({ query }) => page(rows, query));
    const { result } = mountHistory();
    act(() => {
      result.current.setHistory(initialHistory);
      result.current.setOpen(true);
    });
    await waitFor(() => expect(result.current.notifList[0]?.id).toBe(first));
    act(() => result.current.nextPage());
    await waitFor(() => expect(result.current.notifList[0]?.id).toBe(second));
    expect(result.current.hasPreviousPage).toBe(true);

    act(() => result.current.setHistory(!initialHistory));

    await waitFor(() => expect(result.current.notifList[0]?.id).toBe(nextFirst));
    expect(result.current.hasPreviousPage).toBe(false);
    expect(latestQuery().get("beforeId")).toBeNull();
    expect(latestQuery().get("unread")).toBe(unread);
    expect(latestQuery().get("history")).toBe("true");
  });

  it("uses the last visible ID for older pages and restores earlier cursors after new inserts", async () => {
    const rows = Array.from({ length: 66 }, (_, index) => notification(300 - index));
    api.get("/api/notifications", ({ query }) => page(rows, query));
    const { result } = mountHistory();
    act(() => {
      result.current.setHistory(true);
      result.current.setOpen(true);
    });
    await waitFor(() => expect(result.current.notifList).toHaveLength(30));
    expect(result.current.notifList[0].id).toBe(300);
    expect(result.current.notifList[29].id).toBe(271);
    expect(result.current.hasPreviousPage).toBe(false);
    expect(result.current.hasNextPage).toBe(true);
    expect(latestQuery().get("limit")).toBe("31");

    rows.unshift(notification(301));
    act(() => result.current.nextPage());
    await waitFor(() => expect(result.current.notifList[0]?.id).toBe(270));
    expect(latestQuery().get("beforeId")).toBe("271");
    expect(result.current.notifList[29].id).toBe(241);

    act(() => result.current.nextPage());
    await waitFor(() => expect(result.current.notifList.map((row) => row.id)).toEqual([240, 239, 238, 237, 236, 235]));
    expect(latestQuery().get("beforeId")).toBe("241");
    expect(result.current.hasNextPage).toBe(false);

    act(() => result.current.previousPage());
    await waitFor(() => expect(result.current.notifList[0]?.id).toBe(270));
    expect(result.current.notifList[29].id).toBe(241);
    act(() => result.current.previousPage());
    await waitFor(() => expect(result.current.notifList[0]?.id).toBe(300));
    expect(result.current.hasPreviousPage).toBe(false);
  });

  it("drops the previous company's cursor and rows while the new company loads", async () => {
    const firstCompany = Array.from({ length: 62 }, (_, index) => notification(300 - index));
    let releaseNewCompany!: (rows: NotificationItem[]) => void;
    const pendingCompany = new Promise<NotificationItem[]>((resolve) => {
      releaseNewCompany = resolve;
    });
    const companyQueries: Array<{ companyId: number; beforeId: string | null }> = [];
    api.get("/api/notifications", ({ query }) => {
      companyQueries.push({ companyId: session.companyId, beforeId: query.get("beforeId") });
      return session.companyId === 2 ? pendingCompany : page(firstCompany, query);
    });
    const { result, rerender } = mountHistory();
    act(() => {
      result.current.setHistory(true);
      result.current.setOpen(true);
    });
    await waitFor(() => expect(result.current.notifList[0]?.id).toBe(300));
    act(() => result.current.nextPage());
    await waitFor(() => expect(result.current.notifList[0]?.id).toBe(270));

    act(() => {
      session.companyId = 2;
      rerender();
    });

    expect(result.current.notifList).toEqual([]);
    expect(result.current.notifLoading).toBe(true);
    expect(result.current.hasPreviousPage).toBe(false);
    await waitFor(() => expect(companyQueries.at(-1)).toEqual({ companyId: 2, beforeId: null }));
    await act(async () => releaseNewCompany([notification(900, 2)]));
    await waitFor(() => expect(result.current.notifList.map((row) => row.id)).toEqual([900]));
    expect(result.current.notifList[0].companyId).toBe(2);
  });

  it("opens History at its first page for a same-company push, including already-read alerts", async () => {
    const rows = [notification(200, 1, true), ...Array.from({ length: 62 }, (_, index) => notification(100 - index))];
    api.get("/api/notifications", ({ query }) => page(rows, query));
    const { result } = mountHistory();
    act(() => {
      result.current.setActiveTab("erp");
      result.current.setOpen(true);
    });
    await waitFor(() => expect(result.current.notifList[0]?.id).toBe(100));
    act(() => result.current.nextPage());
    await waitFor(() => expect(result.current.notifList[0]?.id).toBe(70));
    act(() => result.current.setOpen(false));

    act(() => {
      worker.dispatchEvent(
        new MessageEvent("message", {
          origin: window.location.origin,
          data: { type: "DAKZO_PUSH_OPEN", companyId: 1 },
        })
      );
    });

    await waitFor(() => expect(result.current.notifList[0]?.id).toBe(200));
    expect(result.current.open).toBe(true);
    expect(result.current.history).toBe(true);
    expect(result.current.activeTab).toBe("all");
    expect(result.current.hasPreviousPage).toBe(false);
    expect(result.current.notifList[0].isRead).toBe(true);
    expect(latestQuery().get("beforeId")).toBeNull();
    expect(latestQuery().get("unread")).toBe("false");
    expect(latestQuery().get("type")).toBeNull();
  });

  it("does not open another company's inbox or accept a push message from a foreign origin", () => {
    const { result } = mountHistory();
    act(() => {
      worker.dispatchEvent(
        new MessageEvent("message", {
          origin: "https://untrusted.example",
          data: { type: "DAKZO_PUSH_OPEN", companyId: 1 },
        })
      );
      worker.dispatchEvent(
        new MessageEvent("message", {
          origin: window.location.origin,
          data: { type: "DAKZO_PUSH_OPEN", companyId: 2 },
        })
      );
    });
    expect(result.current.open).toBe(false);
    expect(result.current.history).toBe(false);
    expect(listRequests()).toHaveLength(0);
  });

  it("keeps a failed history request distinct from an empty inbox and retries it", async () => {
    api.get("/api/notifications", respond(503, { message: "Temporarily unavailable" }));
    const { result } = mountHistory();
    act(() => {
      result.current.setHistory(true);
      result.current.setOpen(true);
    });
    await waitFor(() => expect(result.current.notifError).toBe(true));
    expect(result.current.showNotifEmpty).toBe(false);
    api.get("/api/notifications", [notification(200, 1, true)]);

    await act(async () => {
      await result.current.retryNotifications();
    });

    await waitFor(() => expect(result.current.notifList[0]?.id).toBe(200));
    expect(result.current.notifError).toBe(false);
    expect(result.current.history).toBe(true);
  });
});
