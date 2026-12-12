import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const provider = vi.hoisted(() => ({
  createTransport: vi.fn(),
  sendMail: vi.fn(),
  close: vi.fn(),
}));
vi.mock("nodemailer", () => ({ default: { createTransport: provider.createTransport } }));

import { emailConfigured, sendTicketEmail } from "../server/services/scheduler/ticketNotificationsChannels";

beforeEach(() => {
  vi.resetAllMocks();
  provider.createTransport.mockReturnValue({ sendMail: provider.sendMail, close: provider.close });
  provider.sendMail.mockResolvedValue({ messageId: "test" });
  vi.stubEnv("TICKET_SMTP_HOST", "smtp.example.test");
  vi.stubEnv("TICKET_SMTP_USER", "test-user");
  vi.stubEnv("TICKET_SMTP_PASS", "test-password");
  vi.stubEnv("TICKET_SMTP_FROM", "sender@example.test");
  vi.stubEnv("TICKET_SMTP_PORT", "");
  vi.stubEnv("TICKET_SMTP_SECURE", "false");
});

afterEach(() => vi.unstubAllEnvs());

describe("ticket SMTP provider behavior", () => {
  it("requires every existing readiness field", () => {
    expect(emailConfigured()).toBe(true);
    for (const [key, value] of [
      ["TICKET_SMTP_HOST", "smtp.example.test"],
      ["TICKET_SMTP_USER", "test-user"],
      ["TICKET_SMTP_PASS", "test-password"],
      ["TICKET_SMTP_FROM", "sender@example.test"],
    ]) {
      vi.stubEnv(key, "");
      expect(emailConfigured()).toBe(false);
      vi.stubEnv(key, value);
    }
  });

  it("preserves TLS, timeout, credentials, message and cleanup settings", async () => {
    await sendTicketEmail("recipient@example.test", "Title", "Body");
    expect(provider.createTransport).toHaveBeenCalledExactlyOnceWith({
      host: "smtp.example.test",
      port: 587,
      secure: false,
      auth: { user: "test-user", pass: "test-password" },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
      requireTLS: true,
      tls: { rejectUnauthorized: true },
    });
    expect(provider.sendMail).toHaveBeenCalledExactlyOnceWith({
      from: "sender@example.test",
      to: "recipient@example.test",
      subject: "Title",
      text: "Body",
    });
    expect(provider.close).toHaveBeenCalledTimes(1);
  });

  it("keeps implicit TLS on the configured port and propagates ambiguous provider errors", async () => {
    vi.stubEnv("TICKET_SMTP_SECURE", "true");
    vi.stubEnv("TICKET_SMTP_PORT", "465");
    const failure = new Error("provider timeout");
    provider.sendMail.mockRejectedValueOnce(failure);
    await expect(sendTicketEmail("recipient@example.test", "Title", "Body")).rejects.toBe(failure);
    expect(provider.createTransport).toHaveBeenCalledWith(
      expect.objectContaining({ port: 465, secure: true, requireTLS: false })
    );
    expect(provider.sendMail).toHaveBeenCalledTimes(1);
    expect(provider.close).toHaveBeenCalledTimes(1);
  });
});
