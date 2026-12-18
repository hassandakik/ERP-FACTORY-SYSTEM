import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("Factory and ERP offline request identity", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_OFFLINE_MODE_ENABLED", "1");
    vi.resetModules();
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    localStorage.clear();
  });

  it("refuses to capture a financial request whose earlier online attempt is unconfirmed", async () => {
    const { setKnownOffline } = await import("@/lib/offline/connectivityState");
    const { attachAccountingRequestIdentity, hasPendingAccountingIdentity } =
      await import("@/lib/accountingRequestIdentity");
    const requestModule = await import("@/lib/queryClient");
    const { getApiRequest } = await import("@/lib/factoryApi");
    const delegate = vi.spyOn(requestModule, "apiRequest").mockResolvedValue(new Response(null, { status: 204 }));
    const path = "/api/vouchers/journal";
    const payload = { entries: [{ accountId: 7, amount: "10.00" }] };
    attachAccountingRequestIdentity("POST", path, payload);
    setKnownOffline(true);
    try {
      await expect(getApiRequest("erp")("POST", path, payload)).rejects.toThrow("An earlier save is unconfirmed");
      expect(delegate).not.toHaveBeenCalled();
      expect(hasPendingAccountingIdentity("POST", path, payload)).toBe(true);

      const fresh = { entries: [{ accountId: 7, amount: "12.00" }] };
      await getApiRequest("erp")("POST", path, fresh);
      expect(delegate).toHaveBeenCalledWith("POST", path, fresh);
      expect(hasPendingAccountingIdentity("POST", path, fresh)).toBe(false);
      await getApiRequest("erp")("GET", path);
      expect(delegate).toHaveBeenCalledWith("GET", path, undefined);
    } finally {
      setKnownOffline(false);
    }
  });
});
