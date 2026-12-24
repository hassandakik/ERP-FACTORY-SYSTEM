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

  it("refuses a sender without credentials, a bad recipient and a file that is not a PDF", async () => {
    const pdf = Buffer.from("%PDF-test");
    const sendAs = (over: Partial<typeof settings>, to = chatId, bytes = pdf) =>
      sendAccountStatementPdfExact({ ...settings, ...over }, to, bytes, "statement.pdf", "");
    const missing = "The configured WhatsApp sender is disabled or missing credentials.";
    for (const over of [{ enabled: false }, { instanceId: "" }, { apiToken: "" }])
      expect(await sendAs(over)).toEqual({ success: false, mode: "upload", error: missing });
    expect((await sendAs({}, "243810000111")).error).toContain("The saved WhatsApp recipient is invalid.");
    for (const bytes of [Buffer.alloc(0), Buffer.from("<html>")])
      expect((await sendAs({}, chatId, bytes)).error).toBe(
        "Statement PDF is empty or invalid. No statement was submitted."
      );
    expect(transport.upload).not.toHaveBeenCalled();
  });

  it("retries only an explicit rejection, once, on the shared media host", async () => {
    transport.host.mockReturnValue("https://1234.media.greenapi.com");
    transport.upload.mockImplementation(async (_settings, _body, _headers, shared) =>
      shared ? new Response(JSON.stringify({ idMessage: messageId })) : new Response("failed to upload file")
    );
    expect(await send()).toMatchObject({ success: true, messageId });
    expect(transport.upload.mock.calls.map((args) => args[3])).toEqual([undefined, true]);
    transport.upload.mockImplementation(async () => new Response("failed to upload file"));
    expect(await send()).toEqual({ success: false, mode: "upload", error: "GREEN API rejected the PDF upload." });
    expect(transport.upload).toHaveBeenCalledTimes(4);
  });

  it("says whether a refused upload may still have been queued", async () => {
    const reply = async (status: number) => {
      transport.upload.mockResolvedValueOnce(new Response("no", { status }));
      return send();
    };
    for (const status of [500, 408, 429])
      expect(await reply(status)).toMatchObject({
        uncertain: true,
        error: `GREEN API returned HTTP ${status}. Outcome unknown; check the queue before retrying.`,
      });
    expect(await reply(400)).toEqual({
      success: false,
      mode: "upload",
      error: "GREEN API returned HTTP 400. Check the sender and saved recipient.",
    });
    expect((await reply(403)).error).toContain("rejected the configured sender credentials");
  });

  it("reports an unknown receipt when it cannot ask or understand the answer", async () => {
    const receipt = {
      type: "outgoing",
      typeMessage: "documentMessage",
      idMessage: messageId,
      chatId,
      sendByApi: true,
    };
    const status = (statusMessage: string) => new Response(JSON.stringify({ ...receipt, statusMessage }));
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(status("pending"))
      .mockResolvedValueOnce(status("yellowCard"))
      .mockResolvedValueOnce(status("noAccount"))
      .mockResolvedValueOnce(new Response("not found", { status: 404 }))
      .mockResolvedValueOnce(new Response("busy", { status: 503 }))
      .mockRejectedValueOnce(new Error("offline"));
    vi.stubGlobal("fetch", fetch);
    const answers = [];
    for (let asked = 0; asked < 6; asked += 1)
      answers.push(await readAccountStatementWhatsAppReceipt(settings, chatId, messageId));
    expect(answers).toEqual(["pending", "yellowCard", "unknown", "accepted", "unknown", "unknown"]);
    expect(await readAccountStatementWhatsAppReceipt(settings, chatId, "no")).toBe("unknown");
    expect(fetch).toHaveBeenCalledTimes(6);
  });
});
