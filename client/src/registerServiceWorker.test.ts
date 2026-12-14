import { afterEach, describe, expect, it, vi } from "vitest";

const originalServiceWorker = Object.getOwnPropertyDescriptor(navigator, "serviceWorker");

afterEach(() => {
  vi.resetModules();
  vi.restoreAllMocks();
  if (originalServiceWorker) {
    Object.defineProperty(navigator, "serviceWorker", originalServiceWorker);
  } else {
    Reflect.deleteProperty(navigator, "serviceWorker");
  }
});

describe("service worker registration", () => {
  it("uses the no-cache registration and falls back for older implementations", async () => {
    const register = vi
      .fn()
      .mockRejectedValueOnce(new Error("updateViaCache unsupported"))
      .mockResolvedValueOnce(undefined);

    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: { register },
    });

    // The registration script is a side-effect module with no exports, so it is
    // loaded through Vite's glob loader rather than a typed static specifier.
    await import.meta.glob("./registerServiceWorker.ts")["./registerServiceWorker.ts"]();
    window.dispatchEvent(new Event("load"));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(register).toHaveBeenNthCalledWith(1, "/sw.js", { updateViaCache: "none" });
    expect(register).toHaveBeenNthCalledWith(2, "/sw.js");
  });
});
