/** Keeping the prepared offline copy current in the background, and stopping it when access or the connection goes. */
import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.hoisted(() => vi.stubEnv("VITE_OFFLINE_PAGE_READS_ENABLED", "1"));
import {
  BACKGROUND_REFRESH_EVENT,
  getOfflineBackgroundStatus,
  setOfflineAutoPreparationEnabled,
  startOfflineBackgroundPreparation,
} from "@/lib/offline/offlineBackgroundPreparation";
import { useOfflineReadScopeLifecycle } from "@/app/useOfflineReadScopeLifecycle";
import { installOfflineBackgroundTransport } from "@/lib/offline/offlineBackgroundTransport";
import { getVerifiedOfflineReadScope, revokeOfflineReadScope } from "@/lib/offline/saveVerifiedOfflineReadBatch";
import { getOfflineReadGrant } from "@/lib/offline/offlineReadCacheFindColdStartTicket";
import { offlineReadHeaders } from "./offline/offlinePreparationWorld";
import { verifiedBrowserActor } from "./offline/verifiedBrowserActor";

const actor = { companyId: 7, userId: "u-1" };
const identity: Record<string, unknown> = {
  "/api/auth/me": { id: "u-1", currentRole: "Admin", active: true },
  "/api/auth/session-company": { companyId: 7 },
  "/api/user/companies": [{ companyId: 7, role: "Admin", companyActive: true }],
};
let refused: string | null;
const transport = vi.fn<typeof fetch>(async (input) => {
  const url = String(input);
  const status = url === refused ? 403 : 200;
  return new Response(JSON.stringify(identity[url] ?? [{ id: 1 }]), {
    status,
    headers: { ...offlineReadHeaders(actor), "X-ERP-Offline-Core-Scope": "7:u-1" },
  });
});
const status = () => getOfflineBackgroundStatus();
const refreshNow = () => window.dispatchEvent(new Event(BACKGROUND_REFRESH_EVENT));
let stop: () => void = () => undefined;

beforeEach(async () => {
  localStorage.clear();
  refused = null;
  transport.mockClear();
  await verifiedBrowserActor(actor, "Admin");
  installOfflineBackgroundTransport(transport);
  vi.stubGlobal("fetch", transport);
});
afterEach(() => {
  stop();
  stop = () => undefined;
  revokeOfflineReadScope();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("background preparation", () => {
  it("downloads the reviewed screens and says when it is ready", async () => {
    stop = startOfflineBackgroundPreparation(actor, "factory", "Admin");
    refreshNow();
    await waitFor(() => expect(status()?.state).toBe("ready"));
    expect(status()?.completed).toBe(status()?.total);
    expect(status()?.lastUpdatedAt).not.toBeNull();
    const factory = transport.mock.calls.find(([url]) => String(url) === "/api/factory/suppliers");
    expect(new Headers(factory?.[1]?.headers).get("x-factory-page")).toBe("/factory/suppliers");
    stop();
    expect(status()).toBeNull();
  });

  it("keeps earlier copies and reports a screen that was refused", async () => {
    refused = "/api/factory/suppliers";
    stop = startOfflineBackgroundPreparation(actor, "factory", "Admin");
    refreshNow();
    await waitFor(() => expect(status()?.state).toBe("partial"));
    expect(status()?.detail).toContain("previous valid copies are retained");
  });

  it("leaves the work to another tab that is already doing it", async () => {
    vi.stubGlobal("navigator", {
      onLine: true,
      locks: { request: async (_name: string, _options: object, run: (lock: null) => Promise<void>) => run(null) },
    });
    stop = startOfflineBackgroundPreparation(actor, "factory", "Admin");
    refreshNow();
    await waitFor(() => expect(status()?.state).toBe("partial"));
    expect(transport).not.toHaveBeenCalled();
  });

  it("waits while disconnected or locked, and pauses when switched off", async () => {
    stop = startOfflineBackgroundPreparation(actor, "erp", "Admin");
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    refreshNow();
    expect(status()).toMatchObject({ state: "waiting", detail: expect.stringContaining("Connect and unlock") });
    window.dispatchEvent(new Event("offline"));
    document.dispatchEvent(new Event("visibilitychange"));
    online.mockReturnValue(true);
    document.dispatchEvent(new Event("visibilitychange"));
    setOfflineAutoPreparationEnabled(actor, false);
    expect(status()?.state).toBe("paused");
    setOfflineAutoPreparationEnabled(actor, true);
    window.dispatchEvent(new StorageEvent("storage", { key: 'erp:offline-auto:[7,"u-1"]' }));
    revokeOfflineReadScope();
    refreshNow();
    expect(status()?.state).toBe("waiting");
    expect(transport).not.toHaveBeenCalled();
  });
});

describe("offline access follows the signed-in company", () => {
  const follow = () => renderHook(() => useOfflineReadScopeLifecycle(7, "u-1", "factory", "Admin"));

  it("verifies the user, starts the background work and stops on leaving", async () => {
    revokeOfflineReadScope();
    const view = follow();
    await waitFor(() => expect(getVerifiedOfflineReadScope()).toMatchObject(actor));
    await waitFor(() => expect(status()?.state).not.toBe("refreshing"));
    view.unmount();
    await waitFor(() => expect(getVerifiedOfflineReadScope()).toBeNull());
    expect(status()).toBeNull();
  });

  it("removes the saved copy when permission is withdrawn, then checks again", async () => {
    follow();
    await waitFor(() => expect(getVerifiedOfflineReadScope()).toMatchObject(actor));
    expect(await getOfflineReadGrant(actor)).toBeTruthy();
    window.dispatchEvent(new Event("erp:permissions-revalidate"));
    await waitFor(async () => expect(await getOfflineReadGrant(actor)).toBeFalsy());
    await waitFor(() => expect(getVerifiedOfflineReadScope()).toMatchObject(actor));
  });

  it("closes offline access when another tab signs out, and reopens it on reconnecting", async () => {
    follow();
    await waitFor(() => expect(getVerifiedOfflineReadScope()).toMatchObject(actor));
    window.dispatchEvent(new StorageEvent("storage", { key: "erp_offline_logout_broadcast" }));
    await waitFor(() => expect(getVerifiedOfflineReadScope()).toBeNull());
    window.dispatchEvent(new Event("online"));
    await waitFor(() => expect(getVerifiedOfflineReadScope()).toMatchObject(actor));
  });
});
