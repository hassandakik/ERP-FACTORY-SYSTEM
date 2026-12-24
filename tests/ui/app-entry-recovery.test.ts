/** The page entry (main.tsx): recovering once from files a new release removed, and handing on service worker news. */
import { act, waitFor } from "@testing-library/react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const worker = new EventTarget();
const register = vi.fn().mockRejectedValueOnce(new Error("old browser")).mockResolvedValue({});
const update = vi.fn(async () => undefined);
const postMessage = vi.fn((_message: unknown, [port]: MessagePort[]) => port.postMessage("done"));

// The page entry keeps its root to itself; watching render() on the shared class finds it.
const rootClass: Root = Object.getPrototypeOf(createRoot(document.createElement("div")));
let app: Root | undefined;

const rejection = (reason: unknown) => {
  const event = new Event("unhandledrejection", { cancelable: true });
  Object.assign(event, { reason });
  window.dispatchEvent(event);
  return event.defaultPrevented;
};
const failAsset = () => window.dispatchEvent(new Event("erp:asset-load-failed"));

beforeAll(async () => {
  vi.stubEnv("DEV", false);
  Object.assign(worker, { register, controller: { postMessage }, getRegistration: async () => ({ update }) });
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: worker });
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("{}", { status: 401 }))
  );
  window.history.replaceState({}, "", "/login?_sw=1&keep=1");
  document.body.innerHTML = '<div id="root"></div>';
  vi.useFakeTimers({ toFake: ["setTimeout"], shouldAdvanceTime: true });
  sessionStorage.setItem("swReload:/login", "1");
  const render = vi.spyOn(rootClass, "render");
  await act(async () => {
    await import("@/main");
  });
  [app] = render.mock.contexts as Root[];
  render.mockRestore();
  await act(() => vi.advanceTimersByTimeAsync(10_500));
  vi.useRealTimers();
});
beforeEach(() => {
  sessionStorage.clear();
});
afterAll(async () => {
  // Close the app, or React's remaining work runs after this file's page is gone.
  expect(app).toBeDefined();
  await act(async () => app?.unmount());
  Reflect.deleteProperty(navigator, "serviceWorker");
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("page entry", () => {
  it("tidies the address and recovery notes once the page has stayed up", () => {
    expect(window.location.search).toBe("?keep=1");
    expect(document.documentElement.dataset.offlinePageReads).toBe("disabled");
  });

  it("installs the service worker, with a second try for old browsers", async () => {
    window.dispatchEvent(new Event("load"));
    await waitFor(() => expect(register).toHaveBeenCalledTimes(2));
    expect(register).toHaveBeenLastCalledWith("/sw.js");
  });

  it("announces a new release without reloading the page", () => {
    const updated = vi.fn();
    window.addEventListener("erp:service-worker-updated", updated, { once: true });
    worker.dispatchEvent(new MessageEvent("message", { data: { type: "SW_UPDATED", version: "3.4" } }));
    expect(updated.mock.calls[0][0].detail).toEqual({ version: "3.4" });
    worker.dispatchEvent(new MessageEvent("message", { data: { type: "TRIGGER_SYNC" } }));
  });

  it("ignores cancelled requests and ordinary errors", () => {
    expect(rejection(Object.assign(new Error("Loading chunk 4"), { name: "AbortError" }))).toBe(false);
    expect(rejection("server said no")).toBe(false);
    expect(rejection(null)).toBe(false);
  });

  it("does nothing while disconnected, where a reload cannot help", () => {
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    failAsset();
    window.dispatchEvent(new Event("erp:screen-feed-module-load-failed"));
    expect(sessionStorage).toHaveLength(0);
    online.mockRestore();
  });

  it("offers a button instead of reloading a second time", async () => {
    sessionStorage.setItem("assetRecovery:/login", "1");
    failAsset();
    const button = await waitFor(() => {
      const found = document.querySelector<HTMLButtonElement>("body > div:not(#root) button");
      if (!found) throw new Error("no recovery button");
      return found;
    });
    expect(update).not.toHaveBeenCalled();
    button.click();
    expect(button).toBeDisabled();
    // The button clears the saved files before it loads the current version.
    await waitFor(() => expect(sessionStorage.getItem("assetRecovery:/login")).toBeNull());
    expect(update).toHaveBeenCalledTimes(1);
    expect(postMessage.mock.calls.map(([message]) => message)).toEqual([{ type: "CLEAR_APP_CACHES" }]);
  });

  it("reloads once, keeping the saved files, when a release removed them", async () => {
    update.mockClear();
    postMessage.mockClear();
    expect(rejection(new Error("Failed to fetch dynamically imported module: /assets/x.js"))).toBe(true);
    await waitFor(() => expect(sessionStorage.getItem("assetRecovery:/login")).not.toBeNull());
    // A second failure during the recovery does not start another one.
    failAsset();
    expect(update).not.toHaveBeenCalled();
    expect(postMessage).not.toHaveBeenCalled();
    window.dispatchEvent(new Event("erp:screen-feed-module-load-failed"));
    expect(sessionStorage.getItem("screenFeedAssetRecovery:/login")).not.toBeNull();
    window.dispatchEvent(new Event("erp:screen-feed-module-loaded"));
    expect(sessionStorage.getItem("screenFeedAssetRecovery:/login")).toBeNull();
  });
});
