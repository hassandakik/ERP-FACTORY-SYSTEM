// @vitest-environment node
/**
 * Outside a browser tab (server rendering, workers, Node tests) there is no
 * window to signal other tabs through. Revalidation still refetches the cached
 * access reads, and the listener installs as a no-op.
 */
import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import {
  _testOnly_resetPermissionRevalidation,
  installPermissionRevalidationListener,
  requestPermissionRevalidation,
} from "@/lib/permissionRevalidation";

describe("permission revalidation without a window", () => {
  it("refetches access reads without signalling other tabs", () => {
    expect(typeof window).toBe("undefined");
    _testOnly_resetPermissionRevalidation();
    const client = new QueryClient();
    const invalidate = vi.spyOn(client, "invalidateQueries").mockResolvedValue(undefined);

    expect(requestPermissionRevalidation(client, 20_000)).toBe(true);
    expect(invalidate).toHaveBeenCalledTimes(1);
  });

  it("installs no listener and returns a harmless unsubscribe", () => {
    const stop = installPermissionRevalidationListener(new QueryClient());
    expect(stop()).toBeUndefined();
  });
});
