import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { isOfflinePosCashInput } from "@shared/offlinePosCashPolicy";

// The real modules are exercised: the build flag is set through the
// environment and the modules are re-imported, so no module is replaced.
async function loadClient() {
  vi.resetModules();
  const [{ apiRequest, queryClient }, { getAppDate, setAppTimezone }, { setKnownOffline }] = await Promise.all([
    import("@/lib/queryClient"),
    import("@/lib/queryClientGetAppDate"),
    import("@/lib/offline/connectivityState"),
  ]);
  return { apiRequest, queryClient, getAppDate, setAppTimezone, setKnownOffline };
}

let client: Awaited<ReturnType<typeof loadClient>>;

beforeEach(async () => {
  vi.stubEnv("VITE_OFFLINE_POS_CASH_ENABLED", "1");
  client = await loadClient();
});

afterEach(() => {
  client.setKnownOffline(false);
  client.setAppTimezone(null);
  client.queryClient.clear();
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

it("does not clear an overnight cart by reporting a previous-day sale queued", async () => {
  const featureFlags = await import("@/lib/featureFlags");
  expect(featureFlags.OFFLINE_POS_CASH_ENABLED).toBe(true);
  expect(featureFlags.OFFLINE_MODE_ENABLED).toBe(false);

  vi.useFakeTimers({ toFake: ["Date"] });
  // In Beirut it is already December 11 although UTC still says December 10.
  vi.setSystemTime(new Date("2026-12-10T22:01:00Z"));
  client.setAppTimezone("Asia/Beirut");
  client.setKnownOffline(true);
  client.queryClient.setQueryData(["/api/auth/me"], { id: "cashier", role: "POS" });
  const input = {
    paymentAccountType: "cash",
    currency: "USD",
    clientSaleId: "6e29f795-1665-44b3-847a-63907cb86c68",
    locationId: 1,
    paymentAccountId: 2,
    items: [{ stockItemId: 3, quantity: 1, rate: 25 }],
  };

  // The business day follows the app timezone, not UTC.
  expect(client.getAppDate()).toBe("2026-12-11");

  // A sale dated on the previous (UTC) day is refused before anything is
  // saved on the device, so the cashier's cart is never cleared as "queued".
  await expect(
    client.apiRequest("POST", "/api/pos/sales", { ...input, voucherDate: "2026-12-10" })
  ).rejects.toMatchObject({ message: "OFFLINE_WRITE_NOT_AVAILABLE" });

  // The same sale dated on the local business day passes the offline gate.
  expect(isOfflinePosCashInput({ ...input, voucherDate: "2026-12-10" }, client.getAppDate())).toBe(false);
  expect(isOfflinePosCashInput({ ...input, voucherDate: "2026-12-11" }, client.getAppDate())).toBe(true);
});
