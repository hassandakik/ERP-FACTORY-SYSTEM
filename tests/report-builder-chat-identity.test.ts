import { afterEach, describe, expect, it, vi } from "vitest";
import { createRecipientSchema } from "../shared/reportBuilder/deliveryCommands";
import { approvedRecipient, readAutomationPolicy } from "../server/services/reportBuilder/automation-grant/automationPolicy";
import { sendReportWorkbook } from "../server/services/reportBuilder/automation-grant/reportWhatsAppTransport";
import { readReportDeliveryReceipt } from "../server/services/reportBuilder/automation-runtime/deliveryStatusTransport";
import { artifactDigest } from "../server/services/reportBuilder/automation-grant/generatedArtifact";
import { requestGreenApiUpload } from "../server/services/whatsappGreenApiTransport";

vi.mock("../server/services/whatsappGreenApiTransport", () => ({
  requestGreenApiUpload: vi.fn(),
  baseUrl: (_instance: string, _token: string, method: string) => "https://api.greenapi.com/" + method,
}));

const legacyGroup = "79876543210-1581234048@g.us";
const modernGroup = "120363012345678901@g.us";
const id = "00000000-0000-4000-8000-000000000001";
const revision = "2026-11-24T12:00:00.000Z";
const sender = { enabled: true, credentials: { instanceId: "1234567890", apiToken: "synthetic-testing-only-token" } };
const bytes = Buffer.from("synthetic workbook");
const document = {
  bytes,
  sha256: artifactDigest(bytes),
  filename: "report-2026-11-24.xlsx",
  reportingDate: "2026-11-24",
};

afterEach(() => vi.unstubAllGlobals());

describe("exact report recipient identity across supported WhatsApp group formats", () => {
  it.each([legacyGroup, modernGroup])(
    "accepts an explicitly selected group %s without rewriting its identity",
    (chatId) => {
      const parsed = createRecipientSchema.safeParse({ name: "Synthetic group", kind: "group", chatId });
      expect(parsed.success).toBe(true);
      if (parsed.success) expect(parsed.data.chatId).toBe(chatId);
      expect(createRecipientSchema.safeParse({ name: "Synthetic", kind: "individual", chatId }).success).toBe(false);
    }
  );

  it("pins approval to the original legacy chat and exact recipient revision", () => {
    const policy = readAutomationPolicy(
      JSON.stringify({
        version: 1,
        owners: [
          {
            companyId: 1,
            sender: { settingsId: 2, instanceId: "1234567890" },
            maintenance: false,
            grants: [
              {
                principalUserId: id,
                templateId: id,
                versionId: id,
                sourceCompanyIds: [],
                expiresAt: "2026-12-24T12:00:00.000Z",
                recipients: [{ recipientId: id, chatId: legacyGroup, approvedRevision: revision }],
              },
            ],
          },
        ],
      })
    );
    const rule = policy.owners[0].grants[0];
    expect(approvedRecipient(rule, id, legacyGroup, revision)).toBe(true);
    expect(approvedRecipient(rule, id, legacyGroup.replace("-", ""), revision)).toBe(false);
    expect(approvedRecipient(rule, id, legacyGroup, "2026-11-24T12:00:01.000Z")).toBe(false);
  });

  it("uploads once to the approved legacy group without changing the chat ID", async () => {
    vi.mocked(requestGreenApiUpload)
      .mockReset()
      .mockResolvedValue(new Response(JSON.stringify({ idMessage: "synthetic-message" })));
    expect(await sendReportWorkbook(sender, { ...document, chatId: legacyGroup })).toEqual({
      outcome: "accepted",
      messageId: "synthetic-message",
    });
    expect(requestGreenApiUpload).toHaveBeenCalledTimes(1);
    expect(String(vi.mocked(requestGreenApiUpload).mock.calls[0][1])).toContain(legacyGroup);
  });

  it("reconciles a matching legacy group document receipt, not another group", async () => {
    const target = { messageId: "synthetic-message", chatId: legacyGroup, filename: document.filename };
    const receipt = {
      type: "outgoing",
      typeMessage: "documentMessage",
      sendByApi: true,
      idMessage: target.messageId,
      chatId: legacyGroup,
      fileName: document.filename,
      statusMessage: "delivered",
    };
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(receipt)))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ...receipt, chatId: modernGroup })));
    vi.stubGlobal("fetch", fetch);
    expect(await readReportDeliveryReceipt(sender, target)).toBe(true);
    expect(await readReportDeliveryReceipt(sender, target)).toBe(false);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ chatId: legacyGroup, idMessage: target.messageId });
  });

  it("rejects malformed and unsupported identities before any network operation", async () => {
    const invalid = [
      "12345-67890@c.us",
      "12345--67890@g.us",
      "12345-67890-12345@g.us",
      "12345-@g.us",
      " 123456789@g.us",
      "123456789@g.us\n",
      "https://123456789@g.us",
      "abc-123456789@g.us",
      "1".repeat(26) + "@g.us",
      "12345-" + "1".repeat(26) + "@g.us",
      "123456789@lid",
    ];
    vi.mocked(requestGreenApiUpload).mockReset();
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    for (const chatId of invalid) {
      expect(createRecipientSchema.safeParse({ name: "Synthetic", kind: "group", chatId }).success).toBe(false);
      expect((await sendReportWorkbook(sender, { ...document, chatId })).outcome).toBe("failed");
      expect(
        await readReportDeliveryReceipt(sender, { messageId: "synthetic-message", chatId, filename: document.filename })
      ).toBe(false);
    }
    expect(requestGreenApiUpload).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });
});
