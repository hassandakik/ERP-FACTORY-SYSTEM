import { afterEach, describe, expect, it, vi } from "vitest";
import { createECDH } from "node:crypto";
import { isValidPushEndpoint, validateBrowserSubscription, sendBrowserPush } from "../server/services/webPushTransport";

const oldEnv = {
  key: process.env.WEB_PUSH_VAPID_PUBLIC_KEY,
  secret: process.env.WEB_PUSH_VAPID_PRIVATE_KEY,
  subject: process.env.WEB_PUSH_VAPID_SUBJECT,
};
afterEach(() => {
  vi.unstubAllGlobals();
  if (oldEnv.key === undefined) delete process.env.WEB_PUSH_VAPID_PUBLIC_KEY;
  else process.env.WEB_PUSH_VAPID_PUBLIC_KEY = oldEnv.key;
  if (oldEnv.secret === undefined) delete process.env.WEB_PUSH_VAPID_PRIVATE_KEY;
  else process.env.WEB_PUSH_VAPID_PRIVATE_KEY = oldEnv.secret;
  if (oldEnv.subject === undefined) delete process.env.WEB_PUSH_VAPID_SUBJECT;
  else process.env.WEB_PUSH_VAPID_SUBJECT = oldEnv.subject;
});

describe("Phase 2 Web Push transport", () => {
  it("rejects non-browser endpoints to avoid server-side request forgery", () => {
    for (const endpoint of [
      "http://127.0.0.1/push",
      "https://localhost/push",
      "https://169.254.169.254/latest",
      "https://evil.example.org/push",
      "https://web.push.apple.com.evil.example.org/push",
    ]) {
      expect(isValidPushEndpoint(endpoint)).toBe(false);
    }
    expect(isValidPushEndpoint("https://fcm.googleapis.com/fcm/send/abc")).toBe(true);
    expect(isValidPushEndpoint("https://web.push.apple.com/test")).toBe(true);
  });

  it("validates encryption keys and rejects malformed device subscriptions", () => {
    const receiver = createECDH("prime256v1");
    receiver.generateKeys();
    const endpoint = "https://fcm.googleapis.com/fcm/send/test";
    const valid = {
      endpoint,
      p256dh: receiver.getPublicKey().toString("base64url"),
      auth: Buffer.alloc(16, 1).toString("base64url"),
    };
    expect(validateBrowserSubscription(valid)).toBe(true);
    expect(validateBrowserSubscription({ ...valid, auth: "invalid" })).toBe(false);
  });

  it("sends AES128GCM encrypted payload with a VAPID signature", async () => {
    const vapid = createECDH("prime256v1");
    vapid.generateKeys();
    process.env.WEB_PUSH_VAPID_PUBLIC_KEY = vapid.getPublicKey().toString("base64url");
    // Node drops leading zero bytes, so about 1 key in 256 comes out short. Pad it like the key generator does.
    const scalar = vapid.getPrivateKey();
    const privateKey = Buffer.concat([Buffer.alloc(32 - scalar.length), scalar]);
    process.env.WEB_PUSH_VAPID_PRIVATE_KEY = privateKey.toString("base64url");
    process.env.WEB_PUSH_VAPID_SUBJECT = "mailto:test@example.com";
    const receiver = createECDH("prime256v1");
    receiver.generateKeys();
    const mock = vi.fn(async (_url: string, _init: RequestInit) => ({ status: 201 }));
    vi.stubGlobal("fetch", mock);
    const status = await sendBrowserPush(
      {
        endpoint: "https://fcm.googleapis.com/fcm/send/test",
        p256dh: receiver.getPublicKey().toString("base64url"),
        auth: Buffer.alloc(16, 3).toString("base64url"),
      },
      { notificationId: 7, companyId: 9, title: "Order updated" }
    );
    expect(status).toBe(201);
    const args = mock.mock.calls[0];
    expect(args[0]).toBe("https://fcm.googleapis.com/fcm/send/test");
    expect((args[1].headers as Record<string, string>)["Content-Encoding"]).toBe("aes128gcm");
    expect((args[1].headers as Record<string, string>).Authorization).toMatch(/^vapid t=/);
    expect(Buffer.from(args[1].body as Uint8Array).includes(Buffer.from("Order updated"))).toBe(false);
  });
});
