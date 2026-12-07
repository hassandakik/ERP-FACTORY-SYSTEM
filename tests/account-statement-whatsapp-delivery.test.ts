import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  sendAccountStatementPdfExact,
  readAccountStatementWhatsAppReceipt,
  statementDeliveryTransport,
} from "../server/services/accountStatementWhatsAppDelivery";
const transport = {
  state: vi.fn(),
  upload: vi.fn(),
  host: vi.fn(() => "https://media.greenapi.com"),
  rejected: vi.fn((body: string) => body === "failed to upload file"),
  baseUrl: vi.fn(() => "https://api.greenapi.com/test"),
};
const realTransport = { ...statementDeliveryTransport };
const settings = {
  instanceId: "1234567890",
  apiToken: "test-token",
  enabled: true,
  monthlyAutoSend: false,
  dailyAutoSend: false,
  dailyRecipientId: null,
};
const chatId = "243810000111@c.us";
const messageId = "3EB0C767D097B7C7C030";
const send = () =>
  sendAccountStatementPdfExact(settings, chatId, Buffer.from("%PDF-test"), "statement.pdf", "Statement");
beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(statementDeliveryTransport, {
    getStrictGreenMainInstanceState: transport.state,
    requestGreenApiUpload: transport.upload,
    getGreenApiHost: transport.host,
    isExplicitGreenApiUploadRejection: transport.rejected,
    baseUrl: transport.baseUrl,
  });
  transport.state.mockResolvedValue("authorized");
  transport.host.mockReturnValue("https://media.greenapi.com");
});
afterEach(() => {
  vi.unstubAllGlobals();
  Object.assign(statementDeliveryTransport, realTransport);
});
describe("manual statement delivery", () => {
  it("does not queue when the selected WhatsApp instance is disconnected", async () => {
    transport.state.mockResolvedValue("notAuthorized");
    expect(await send()).toMatchObject({ success: false, error: expect.stringContaining("notAuthorized") });
    expect(transport.upload).not.toHaveBeenCalled();
  });
  it("returns a provider receipt without claiming delivery", async () => {
    transport.upload.mockResolvedValueOnce(new Response(JSON.stringify({ idMessage: messageId }), { status: 200 }));
    expect(await send()).toEqual({ success: true, mode: "upload", messageId, senderInstanceId: settings.instanceId });
    expect(transport.upload).toHaveBeenCalledTimes(1);
    expect(transport.upload.mock.calls[0][0]).toEqual(settings);
  });
  it("never switches to another sender on credential rejection", async () => {
    transport.upload.mockResolvedValueOnce(new Response("Unauthorized", { status: 401 }));
    expect(await send()).toMatchObject({ success: false, error: expect.stringContaining("credentials") });
    expect(transport.upload).toHaveBeenCalledTimes(1);
  });
  it("does not resend after an ambiguous upload or missing acknowledgement", async () => {
    transport.upload.mockRejectedValueOnce(new Error("timeout"));
    expect(await send()).toMatchObject({ success: false, uncertain: true });
    transport.upload.mockResolvedValueOnce(new Response("{}", { status: 200 }));
    expect(await send()).toMatchObject({ success: false, uncertain: true });
    expect(transport.upload).toHaveBeenCalledTimes(2);
  });
  it("checks only the exact original document and recipient", async () => {
    const receipt = {
      type: "outgoing",
      typeMessage: "documentMessage",
      idMessage: messageId,
      chatId,
      sendByApi: true,
      statusMessage: "delivered",
    };
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(receipt)))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ...receipt, chatId: "99999999999@c.us" })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ...receipt, statusMessage: "failed" })))
      .mockResolvedValueOnce(new Response("not found", { status: 400 }));
    vi.stubGlobal("fetch", fetch);
    expect(await readAccountStatementWhatsAppReceipt(settings, chatId, messageId)).toBe("delivered");
    expect(await readAccountStatementWhatsAppReceipt(settings, chatId, messageId)).toBe("unknown");
    expect(await readAccountStatementWhatsAppReceipt(settings, chatId, messageId)).toBe("failed");
    expect(await readAccountStatementWhatsAppReceipt(settings, chatId, messageId)).toBe("accepted");
    expect(transport.upload).not.toHaveBeenCalled();
  });
});
