import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  _testOnly_isSessionTrafficBlocked,
  _testOnly_resetSessionExpired,
  _testOnly_setRedirectFn,
  handlePossibleSessionExpiry,
  queryClient,
} from "@/lib/queryClient";
import {
  activateVerifiedOfflineReadScope,
  getVerifiedOfflineReadScope,
} from "@/lib/offline/saveVerifiedOfflineReadBatch";

function response(status: number): Response {
  return new Response(null, { status });
}

function authMe401(): typeof window.fetch {
  return vi.fn(async () => response(401)) as typeof window.fetch;
}

describe("session expiry traffic quiescence", () => {
  beforeEach(() => {
    _testOnly_resetSessionExpired();
    _testOnly_setRedirectFn(() => undefined);
  });

  it("blocks protected traffic, cancels active queries and revokes offline reads after confirmed expiry", async () => {
    activateVerifiedOfflineReadScope({ companyId: 1, userId: "user-1" });
    const cancelSpy = vi.spyOn(queryClient, "cancelQueries").mockResolvedValue(undefined);

    await handlePossibleSessionExpiry(response(401), "/api/reports/example", authMe401());

    expect(_testOnly_isSessionTrafficBlocked()).toBe(true);
    expect(cancelSpy).toHaveBeenCalledTimes(1);
    // The offline scope is revoked by a lazily loaded module: wait for it, so it
    // is never still loading when this file's environment is torn down.
    await vi.waitFor(() => expect(getVerifiedOfflineReadScope()).toBeNull());
  });
});
