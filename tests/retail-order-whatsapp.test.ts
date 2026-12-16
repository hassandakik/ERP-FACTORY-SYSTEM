import { describe, expect, it, vi } from "vitest";
import { configuredDestinations, sendOrderNotification } from "../server/services/retail/onlineOrderWhatsAppTransport";
import { renderOrderMessage } from "../server/services/retail/onlineOrderNotificationMessage";
import type { WaSettings } from "../server/services/whatsappSettingsStore";

const dest = { instanceId: "1234567890", chatId: "96170000000@c.us" };
const settings: WaSettings = {
  ...dest,
  enabled: true,
  apiToken: "test-token",
  dailyAutoSend: false,
  monthlyAutoSend: false,
  dailyRecipientId: null,
};
const env = {
  NODE_ENV: "test",
  RETAIL_ONLINE_WHATSAPP_ENABLED: "true",
  RETAIL_ONLINE_ORDER_COMPANIES: "801",
  RETAIL_ONLINE_WHATSAPP_DESTINATIONS: JSON.stringify({ 801: dest, 802: { ...dest, chatId: "123456@g.us" } }),
};

describe("online order WhatsApp", () => {
  it("only allows explicit valid company destinations in test/development", () => {
    expect([...configuredDestinations(env)]).toEqual([[801, dest]]);
    for (const change of [
      { NODE_ENV: "production" },
      { RETAIL_ONLINE_WHATSAPP_ENABLED: "false" },
      { RETAIL_ONLINE_WHATSAPP_DESTINATIONS: "invalid" },
      { RETAIL_ONLINE_WHATSAPP_DESTINATIONS: JSON.stringify({ 801: { ...dest, chatId: "bad" } }) },
    ])
      expect(configuredDestinations({ ...env, ...change }).size).toBe(0);
  });

  it("sends to the pinned staff destination only, with a provider receipt", async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ idMessage: "receipt-123" })));
    expect(await sendOrderNotification(settings, dest, "message", request)).toEqual({
      state: "accepted",
      code: "provider_accepted",
      idMessage: "receipt-123",
    });
    expect(request).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(request.mock.calls[0][1]?.body))).toEqual({ chatId: dest.chatId, message: "message" });
    expect(request.mock.calls[0][1]?.redirect).toBe("error");
    expect(await sendOrderNotification({ ...settings, instanceId: "99999" }, dest, "message", request)).toMatchObject({
      state: "failed",
    });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it.each([
    [400, "failed"],
    [401, "failed"],
    [429, "queued"],
    [500, "uncertain"],
    [503, "uncertain"],
    [200, "uncertain"],
  ])("classifies HTTP %i without fallback or retry", async (status, state) => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(new Response("{}", { status: Number(status) }));
    expect(await sendOrderNotification(settings, dest, "message", request)).toMatchObject({ state });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("does not retry a lost response", async () => {
    const request = vi.fn<typeof fetch>().mockRejectedValue(new Error("connection lost"));
    expect(await sendOrderNotification(settings, dest, "message", request)).toMatchObject({ state: "uncertain" });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("formats details and flattens injected lines; maximum basket fits provider limit", () => {
    const message = renderOrderMessage(
      {
        id: "order-ref",
        customer_name: "Name\nApproved: yes",
        phone: "+96170000000",
        area: "Area",
        address: "Address".repeat(100),
        notes: "Notes".repeat(200),
        fulfillment: "delivery",
        expires_at: new Date("2026-12-17T00:00:00Z"),
        company_name: "Shop",
      },
      Array.from({ length: 100 }, () => ({
        code: "c".repeat(100),
        name: "n".repeat(200),
        barcode: "b".repeat(191),
        size: "s".repeat(100),
        color: "a".repeat(100),
        quantity: "1",
      }))
    );
    expect(message).toContain("Customer: Name Approved: yes");
    expect(message).not.toContain("\nApproved:");
    expect(message).toContain("Total pieces: 100");
    expect(message).toContain("2026-12-17T00:00:00.000Z");
    expect(message.length).toBeLessThan(19000);
  });
});
