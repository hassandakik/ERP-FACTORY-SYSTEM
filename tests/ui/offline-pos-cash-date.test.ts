import { afterEach, expect, it, vi } from "vitest";
import { submitOfflinePosCash } from "@/lib/offline/submitOfflinePosCash";
import { setAppTimezone } from "@/lib/queryClientGetAppDate";

afterEach(() => {
  setAppTimezone(null);
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

it("does not clear an overnight cart by reporting a previous-day sale queued", async () => {
  // The offline POS cash build flag comes from the environment; re-import the real flags with it set.
  vi.stubEnv("VITE_OFFLINE_POS_CASH_ENABLED", "1");
  vi.resetModules();
  const featureFlags = await import("@/lib/featureFlags");
  expect(featureFlags.OFFLINE_POS_CASH_ENABLED).toBe(true);
  expect(featureFlags.OFFLINE_MODE_ENABLED).toBe(false);

  vi.useFakeTimers({ toFake: ["Date"] });
  // In Beirut it is already December 11 although UTC still says December 10.
  vi.setSystemTime(new Date("2026-12-10T22:01:00Z"));
  setAppTimezone("Asia/Beirut");
  const user = { id: "cashier", role: "POS" };
  const capture = vi.fn(async (): Promise<never> => {
    throw Object.assign(new Error("OFFLINE_SAVED_ON_DEVICE"), { name: "OfflineQueued" });
  });
  const input = {
    paymentAccountType: "cash",
    currency: "USD",
    clientSaleId: "6e29f795-1665-44b3-847a-63907cb86c68",
    locationId: 1,
    paymentAccountId: 2,
    items: [{ stockItemId: 3, quantity: 1, rate: 25 }],
  };
  await expect(
    submitOfflinePosCash(user, "POST", "/api/pos/sales", { ...input, voucherDate: "2026-12-10" }, capture)
  ).rejects.toMatchObject({ message: "OFFLINE_WRITE_NOT_AVAILABLE" });
  expect(capture).not.toHaveBeenCalled();
  await expect(
    submitOfflinePosCash(user, "POST", "/api/pos/sales", { ...input, voucherDate: "2026-12-11" }, capture)
  ).rejects.toMatchObject({ name: "OfflineQueued" });
  expect(capture).toHaveBeenCalledExactlyOnceWith(user, "POST", "/api/pos/sales", {
    ...input,
    voucherDate: "2026-12-11",
  });
});
