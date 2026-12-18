import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
const settings = vi.hoisted(() => vi.fn());

beforeEach(async () => {
  const whatsappSettingsStore = await import("../server/services/whatsappSettingsStore");
  vi.spyOn(whatsappSettingsStore, "getWaSettings").mockImplementation(settings);
});

import { sendOrderPhoneCode } from "../server/services/retail/onlineOrderOtpDelivery";
import { otpConfiguration } from "../server/services/retail/onlineOrderOtpConfiguration";

afterEach(() => vi.unstubAllGlobals());
describe("retail OTP transport", () => {
  it("sends only to the requested international phone through the expected main instance", async () => {
    settings.mockResolvedValue({ enabled: true, instanceId: "1234567890", apiToken: "synthetic" });
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ idMessage: "synthetic-id" })));
    vi.stubGlobal("fetch", fetchMock);
    expect(await sendOrderPhoneCode("+96170123456", "123456", "1234567890")).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const payload = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(payload.chatId).toBe("96170123456@c.us");
    expect(payload.message).toContain("123456");
    expect(payload.message).toContain("Do not share");
    expect(await sendOrderPhoneCode("+96170123456", "123456", "9999999999")).toBe(false);
    expect(await sendOrderPhoneCode("96170123456@g.us", "123456", "1234567890")).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("rejects absent, malformed and undersized configuration", () => {
    expect(otpConfiguration({})).toBeNull();
    expect(
      otpConfiguration({
        RETAIL_ONLINE_OTP_ENABLED: "true",
        RETAIL_ONLINE_OTP_SECRET: "short",
        RETAIL_ONLINE_OTP_INSTANCE_ID: "1234567890",
      })
    ).toBeNull();
    expect(
      otpConfiguration({
        RETAIL_ONLINE_OTP_ENABLED: "true",
        RETAIL_ONLINE_OTP_SECRET: "x".repeat(32),
        RETAIL_ONLINE_OTP_INSTANCE_ID: "invalid",
      })
    ).toBeNull();
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});
