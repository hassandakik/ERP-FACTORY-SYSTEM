import { afterEach, describe, expect, it, vi } from "vitest";
import { applyGlobalForceRefresh } from "./globalForceRefresh";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("an administrator refreshes every open screen", () => {
  it("counts down on screen, clears only the app's caches, then reloads once", async () => {
    vi.useFakeTimers();
    const remove = vi.fn(async () => true);
    vi.stubGlobal("caches", { keys: async () => ["erp-shell-1", "someone-else"], delete: remove });
    const postMessage = vi.fn();
    vi.stubGlobal("navigator", { serviceWorker: { controller: { postMessage } } });
    const replace = vi.fn();
    vi.stubGlobal("location", { href: "https://erp.example/daybook?day=1", replace });

    const applied = applyGlobalForceRefresh("token-9");
    const notice = document.querySelector('[data-testid="global-force-refresh-notice"]');
    expect(notice).toHaveTextContent("System refresh in 5 seconds");
    expect(notice).toHaveTextContent("Please save your work");
    await vi.advanceTimersByTimeAsync(4_000);
    expect(notice).toHaveTextContent("System refresh in 1 second");
    expect(replace).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_500);
    await applied;
    expect(notice).toHaveTextContent("Refreshing system");
    expect(postMessage.mock.calls[0][0]).toEqual({ type: "CLEAR_APP_CACHES" });
    expect(remove.mock.calls).toEqual([["erp-shell-1"]]);
    expect(replace).toHaveBeenCalledWith("https://erp.example/daybook?day=1&_force_refresh=token-9");

    await applyGlobalForceRefresh("token-10");
    expect(replace).toHaveBeenCalledTimes(1);
  });
});
