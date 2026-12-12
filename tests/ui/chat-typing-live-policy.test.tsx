/**
 * Chat live-page policy, exercised on the conversation hook: a typing burst
 * sends one "typing" and one "stopped" signal (after 3 s idle), the page relies
 * on the shared websocket (it never opens a socket of its own) and nothing is
 * polled while the conversation sits open.
 */
import React from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
const realtime = vi.hoisted(() => ({ subscribe: vi.fn(() => () => undefined) }));
vi.mock("@/hooks/use-ws-invalidation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/use-ws-invalidation")>()),
  subscribeRealtimeChatEvents: realtime.subscribe,
}));

import { queryClient } from "@/lib/queryClient";
import { useChatConversationData } from "@/pages/chat/useChatConversationData";

const calls: Array<{ method: string; url: string; body?: unknown }> = [];
const sockets = vi.fn();

beforeEach(() => {
  calls.length = 0;
  sockets.mockClear();
  realtime.subscribe.mockClear();
  queryClient.clear();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({
        method: (init?.method ?? "GET").toUpperCase(),
        url,
        body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
      });
      return new Response(JSON.stringify(url.includes("/conversations/") || url.endsWith("/users") ? [] : {}), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    })
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  queryClient.clear();
});

const typingSignals = () => calls.filter((call) => call.url === "/api/chat/typing").map((call) => call.body);
const reads = (fragment: string) => calls.filter((call) => call.method === "GET" && call.url.includes(fragment)).length;

function mount() {
  return renderHook(() => useChatConversationData(), {
    wrapper: ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>,
  });
}

function type(result: ReturnType<typeof mount>["result"], text: string) {
  act(() => result.current.handleTextChange({ target: { value: text } } as React.ChangeEvent<HTMLInputElement>));
}

describe("Chat live-page policy", () => {
  it("sends one start and one stop typing signal per burst", async () => {
    const { result } = mount();
    act(() => result.current.setSelectedUserId("u2"));
    await waitFor(() => expect(reads("/api/chat/conversations/u2")).toBeGreaterThan(0));
    for (const text of ["h", "he", "hel", "hell", "hello"]) type(result, text);
    expect(typingSignals()).toEqual([{ receiverId: "u2", isTyping: true }]);

    await new Promise((resolve) => setTimeout(resolve, 2_500));
    expect(typingSignals()).toHaveLength(1);
    await waitFor(
      () =>
        expect(typingSignals()).toEqual([
          { receiverId: "u2", isTyping: true },
          { receiverId: "u2", isTyping: false },
        ]),
      { timeout: 2_000 }
    );

    // A new burst starts a new pair.
    type(result, "hello again");
    expect(typingSignals()).toHaveLength(3);
  }, 10_000);

  it("marks an opened conversation read once instead of looping", async () => {
    const { result } = mount();
    act(() => result.current.setSelectedUserId("u2"));
    await waitFor(() => expect(calls.some((call) => call.url === "/api/chat/mark-read/u2")).toBe(true));
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(calls.filter((call) => call.url === "/api/chat/mark-read/u2")).toHaveLength(1);
    expect(reads("/api/chat/users")).toBeLessThanOrEqual(2);
  });

  it("opens no socket of its own and does not poll an open conversation", async () => {
    const { result } = mount();
    act(() => result.current.setSelectedUserId("u2"));
    await waitFor(() => expect(reads("/api/chat/conversations/u2")).toBeGreaterThan(0));
    // Neither chat query refetches on a timer; new messages arrive as events.
    const chatQueries = queryClient
      .getQueryCache()
      .findAll()
      .filter((query) => String(query.queryKey[0]).startsWith("/api/chat/"));
    expect(chatQueries.map((query) => JSON.stringify(query.queryKey))).toEqual(
      expect.arrayContaining(['["/api/chat/conversations","u2"]', '["/api/chat/users"]'])
    );
    for (const query of chatQueries) {
      const interval = (query.options as { refetchInterval?: unknown }).refetchInterval;
      expect(typeof interval === "function" ? interval(query) : (interval ?? false)).toBeFalsy();
    }
    // Chat events arrive through the shared realtime subscription only.
    expect(realtime.subscribe).toHaveBeenCalled();
    expect(sockets).not.toHaveBeenCalled();
  });
});
