/**
 * The remote controller context finds the open Remote Support viewer by
 * watching only portal roots (not the whole page subtree), debounces target
 * refreshes, follows a switch to another watched user, and drops the target
 * when the viewer closes.
 */
import { defined } from "@shared/defined";
import React from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  RemoteControllerSessionProvider,
  useRemoteControllerSession,
} from "@/components/RemoteControllerSessionContext";
import { WATCH_TARGET_REFRESH_DEBOUNCE_MS } from "@/components/RemoteControllerSessionContextHelpers";

function Target() {
  const { target } = useRemoteControllerSession();
  return <div data-testid="target">{target ? `${target.userId}/${target.tabId}/${target.username}` : "none"}</div>;
}

const observed: Array<{ target: Node; options?: MutationObserverInit }> = [];
const originalObserve = MutationObserver.prototype.observe;

beforeEach(() => {
  vi.useFakeTimers();
  observed.length = 0;
  vi.spyOn(MutationObserver.prototype, "observe").mockImplementation(function (
    this: MutationObserver,
    target: Node,
    options?: MutationObserverInit
  ) {
    observed.push({ target, options });
    return originalObserve.call(this, target, options);
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify({ sessions: [] }), { status: 200 }))
  );
});

afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function portalWithViewer(userId: string, tabId: string) {
  const portal = document.createElement("div");
  portal.setAttribute("data-radix-portal", "");
  portal.innerHTML = `<div data-testid="dialog-watch-user" data-watched-user-id="${userId}" data-watched-tab-id="${tabId}"><span data-watch-username="cashier"></span></div>`;
  return portal;
}

async function flush(ms = WATCH_TARGET_REFRESH_DEBOUNCE_MS) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

describe("remote controller watch target", () => {
  it("finds the viewer after the debounce, follows a user switch and drops it on close", async () => {
    render(
      <RemoteControllerSessionProvider>
        <Target />
      </RemoteControllerSessionProvider>
    );
    expect(screen.getByTestId("target")).toHaveTextContent("none");

    const portal = portalWithViewer("u7", "tab-1");
    await act(async () => {
      document.body.append(portal);
    });
    // Debounced: nothing changes until the refresh window has passed.
    await flush(WATCH_TARGET_REFRESH_DEBOUNCE_MS - 10);
    expect(screen.getByTestId("target")).toHaveTextContent("none");
    await flush(20);
    expect(screen.getByTestId("target")).toHaveTextContent("u7/tab-1/cashier");

    await act(async () => {
      defined(
        portal.querySelector("[data-testid='dialog-watch-user']"),
        "...('[data-testid='dialog-watch-user']')"
      ).setAttribute("data-watched-user-id", "u9");
    });
    await flush();
    expect(screen.getByTestId("target")).toHaveTextContent("u9/tab-1/cashier");

    await act(async () => {
      portal.remove();
    });
    await flush();
    expect(screen.getByTestId("target")).toHaveTextContent("none");
  });

  it("never observes the whole page subtree; only portal roots are watched deeply", async () => {
    render(
      <RemoteControllerSessionProvider>
        <Target />
      </RemoteControllerSessionProvider>
    );
    const portal = portalWithViewer("u7", "tab-1");
    await act(async () => {
      document.body.append(portal);
    });
    await flush();
    const deep = observed.filter(({ options }) => options?.subtree);
    expect(deep.some(({ target }) => target === document.body)).toBe(false);
    expect(deep.map(({ target }) => target)).toContain(portal);
  });
});
