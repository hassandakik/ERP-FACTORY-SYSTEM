import { describe, it, expect, vi } from "vitest";
import {
  createRecipientSchema,
  queueManualDeliverySchema,
  setScheduleRecipientsSchema,
  DELIVERY_LIMITS,
} from "../shared/reportBuilder/deliveryCommands";
import { classifyUploadResponse, sendReportWorkbook } from "../server/services/reportBuilder/automation-grant/reportWhatsAppTransport";
import { artifactDigest } from "../server/services/reportBuilder/automation-grant/generatedArtifact";
import { requestGreenApiUpload } from "../server/services/whatsappGreenApiTransport";
vi.mock("../server/services/whatsappGreenApiTransport", () => ({ requestGreenApiUpload: vi.fn() }));
const id = "00000000-0000-4000-8000-000000000001",
  other = "00000000-0000-4000-8000-000000000002";
const bytes = Buffer.from("synthetic workbook");
const input = {
  chatId: "123456789@c.us",
  bytes,
  sha256: artifactDigest(bytes),
  filename: "report-2026-11-24.xlsx",
  reportingDate: "2026-11-24",
};
const sender = { enabled: true, credentials: { instanceId: "synthetic", apiToken: "synthetic" } };
describe("report delivery safety", () => {
  it("requires explicit recipient type and rejects enabled or foreign owner fields", () => {
    expect(
      createRecipientSchema.safeParse({ name: "Synthetic", kind: "individual", chatId: input.chatId }).success
    ).toBe(true);
    expect(createRecipientSchema.safeParse({ name: "Synthetic", kind: "group", chatId: input.chatId }).success).toBe(
      false
    );
    expect(
      createRecipientSchema.safeParse({ name: "Synthetic", kind: "individual", chatId: input.chatId, enabled: true })
        .success
    ).toBe(false);
  });
  it("requires unique explicit recipient IDs and rejects arbitrary chat or company", () => {
    expect(queueManualDeliverySchema.safeParse({ runId: id, recipientIds: [id, other] }).success).toBe(true);
    expect(queueManualDeliverySchema.safeParse({ runId: id, recipientIds: [id, id] }).success).toBe(false);
    expect(queueManualDeliverySchema.safeParse({ runId: id, recipientIds: [id], chatId: input.chatId }).success).toBe(
      false
    );
  });
  it("allows explicit removal of all recipients from a disabled schedule", () => {
    expect(
      setScheduleRecipientsSchema.safeParse({
        templateId: id,
        scheduleId: id,
        expectedUpdatedAt: "2026-11-24T12:00:00Z",
        recipientIds: [],
      }).success
    ).toBe(true);
  });
  it("requires provider message ID before recording accepted", () => {
    expect(classifyUploadResponse(200, "message-id")).toEqual({ outcome: "accepted", messageId: "message-id" });
    expect(classifyUploadResponse(200, null).outcome).toBe("uncertain");
  });
  it("marks timeouts, rate limits and server errors uncertain", () => {
    for (const status of [408, 429, 500, 502, 503, 302])
      expect(classifyUploadResponse(status, null).outcome).toBe("uncertain");
    for (const status of [400, 401, 403, 404, 413, 415, 422])
      expect(classifyUploadResponse(status, null).outcome).toBe("failed");
  });
  it("rejects corrupt bytes or disabled sender before any network call", async () => {
    vi.mocked(requestGreenApiUpload).mockClear();
    expect((await sendReportWorkbook(sender, { ...input, sha256: "wrong" })).outcome).toBe("failed");
    expect((await sendReportWorkbook({ ...sender, enabled: false }, input)).outcome).toBe("failed");
    expect(requestGreenApiUpload).not.toHaveBeenCalled();
  });
  it("makes one upload and never falls back after rejection", async () => {
    vi.mocked(requestGreenApiUpload)
      .mockReset()
      .mockResolvedValue(new Response("", { status: 401 }));
    expect((await sendReportWorkbook(sender, input)).outcome).toBe("failed");
    expect(requestGreenApiUpload).toHaveBeenCalledTimes(1);
  });
  it("does not repeat ambiguous transport failures", async () => {
    vi.mocked(requestGreenApiUpload).mockReset().mockRejectedValue(new Error("timeout"));
    expect((await sendReportWorkbook(sender, input)).outcome).toBe("uncertain");
    expect(requestGreenApiUpload).toHaveBeenCalledTimes(1);
    expect(DELIVERY_LIMITS.maxAttempts).toBe(3);
  });
});
