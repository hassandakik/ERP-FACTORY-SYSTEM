import { afterEach, expect, it, vi } from "vitest";

vi.mock("@/lib/featureFlags", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  OFFLINE_MODE_ENABLED: false,
  OFFLINE_POS_CASH_ENABLED: true,
}));

const { capture } = vi.hoisted(() => ({
  capture: vi.fn(async () => {
    throw Object.assign(new Error("OFFLINE_SAVED_ON_DEVICE"), { name: "OfflineQueued" });
  }),
}));
vi.mock("@/lib/offline/browserCapture", () => ({ captureOfflineWriteForSignedInUser: capture }));

import { apiRequest, queryClient } from "@/lib/queryClient";
import { setAppTimezone } from "@/lib/queryClientGetAppDate";
import { setKnownOffline } from "@/lib/offline/connectivityState";

afterEach(() => {
  setKnownOffline(false);
  setAppTimezone(null);
  queryClient.clear();
  vi.useRealTimers();
});

it("does not clear an overnight cart by reporting a previous-day sale queued", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  // In Beirut it is already December 11 although UTC still says December 10.
  vi.setSystemTime(new Date("2026-12-10T22:01:00Z"));
  setAppTimezone("Asia/Beirut");
  setKnownOffline(true);
  queryClient.setQueryData(["/api/auth/me"], { id: "cashier", role: "POS" });
  const input = {
    paymentAccountType: "cash",
    currency: "USD",
    clientSaleId: "6e29f795-1665-44b3-847a-63907cb86c68",
    locationId: 1,
    paymentAccountId: 2,
    items: [{ stockItemId: 3, quantity: 1, rate: 25 }],
  };
  await expect(apiRequest("POST", "/api/pos/sales", { ...input, voucherDate: "2026-12-10" })).rejects.toMatchObject({
    message: "OFFLINE_WRITE_NOT_AVAILABLE",
  });
  expect(capture).not.toHaveBeenCalled();
  await expect(apiRequest("POST", "/api/pos/sales", { ...input, voucherDate: "2026-12-11" })).rejects.toMatchObject({
    name: "OfflineQueued",
  });
  expect(capture).toHaveBeenCalledTimes(1);
});
