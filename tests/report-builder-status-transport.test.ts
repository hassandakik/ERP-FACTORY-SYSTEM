import { afterEach, describe, expect, it, vi } from "vitest";
import { readReportDeliveryReceipt } from "../server/services/reportBuilder/automation-runtime/deliveryStatusTransport";
vi.mock("../server/services/whatsappGreenApiTransport", () => ({
  baseUrl: (_instance: string, _token: string, method: string) => "https://api.greenapi.com/" + method,
}));
const sender = { enabled: true, credentials: { instanceId: "1234567890", apiToken: "synthetic-testing-only-token" } };
const target = { messageId: "SYNTHETIC-MESSAGE-ID", chatId: "123456789@c.us", filename: "report-2026-11-24.xlsx" };
const receipt = {
  type: "outgoing",
  typeMessage: "documentMessage",
  sendByApi: true,
  idMessage: target.messageId,
  chatId: target.chatId,
  fileName: target.filename,
  statusMessage: "delivered",
};
afterEach(() => vi.unstubAllGlobals());
describe("bounded report receipt transport", () => {
  it("does not use a credential fallback or repeat a denied request", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response("", { status: 401 }));
    vi.stubGlobal("fetch", fetch);
    expect(await readReportDeliveryReceipt(sender, target)).toBe(false);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][1]).toMatchObject({ method: "POST", redirect: "error" });
  });
  it("requires matching provider document proof", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(receipt))));
    expect(await readReportDeliveryReceipt(sender, target)).toBe(true);
  });
  it("bounds a chunked body and refuses a hostile message identity", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response("x".repeat(65537)))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ...receipt, chatId: "987654321@c.us" })));
    vi.stubGlobal("fetch", fetch);
    expect(await readReportDeliveryReceipt(sender, target)).toBe(false);
    expect(await readReportDeliveryReceipt(sender, target)).toBe(false);
  });
  it("does not contact the provider with disabled or unsafe credentials", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    expect(await readReportDeliveryReceipt({ ...sender, enabled: false }, target)).toBe(false);
    expect(
      await readReportDeliveryReceipt(
        { ...sender, credentials: { ...sender.credentials, apiToken: "token/path" } },
        target
      )
    ).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
  });
});
