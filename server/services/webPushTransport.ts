import { createECDH, createPrivateKey, createSign, hkdfSync, randomBytes, createCipheriv } from "node:crypto";

/**
 * Native RFC 8291 aes128gcm / RFC 8292 VAPID sender.
 * No Firebase, third-party push service or new npm dependency is required.
 * The endpoint is provided by the user's browser subscription, never by an admin.
 */
export interface BrowserPushSubscription {
  endpoint: string;
  p256dh: string;
  auth: string;
}

const decode = (value: string) => Buffer.from(value, "base64url");
const encode = (value: Buffer) => value.toString("base64url");
const text = (value: string) => Buffer.from(value, "utf8");

export function webPushPublicKey(): string | null {
  const key = process.env.WEB_PUSH_VAPID_PUBLIC_KEY;
  return key && decode(key).length === 65 ? key : null;
}

export function isWebPushConfigured(): boolean {
  const key = webPushPublicKey();
  const secret = process.env.WEB_PUSH_VAPID_PRIVATE_KEY;
  const subject = process.env.WEB_PUSH_VAPID_SUBJECT;
  return !!key && !!secret && decode(secret).length === 32 && !!subject && /^(mailto:|https:\/\/)/.test(subject);
}

export function isValidPushEndpoint(endpoint: string): boolean {
  try {
    const parsed = new URL(endpoint);
    // Browser push endpoints must be HTTPS. Do not allow SSRF to local networks.
    if (parsed.protocol !== "https:" || parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host === "localhost" ||
      host.endsWith(".local") ||
      /^(?:127\.|10\.|192\.168\.|169\.254\.|0\.|::1$|\[::1\]$)/.test(host)
    )
      return false;
    // Standard browser push services; an explicit allowlist avoids arbitrary
    // outbound requests from a user-submitted URL (including DNS rebinding).
    return (
      host === "fcm.googleapis.com" ||
      host === "updates.push.services.mozilla.com" ||
      host === "web.push.apple.com" ||
      host.endsWith(".push.apple.com") ||
      host === "notify.windows.com" ||
      host.endsWith(".notify.windows.com")
    );
  } catch {
    return false;
  }
}

export function validateBrowserSubscription(sub: BrowserPushSubscription): boolean {
  if (!isValidPushEndpoint(sub.endpoint) || sub.endpoint.length > 2048) return false;
  try {
    const publicKey = decode(sub.p256dh);
    const secret = decode(sub.auth);
    return publicKey.length === 65 && publicKey[0] === 4 && secret.length === 16;
  } catch {
    return false;
  }
}

function seal(payload: string, receiverPublicKey: string, receiverAuth: string): Buffer {
  const receiver = decode(receiverPublicKey);
  const auth = decode(receiverAuth);
  const sender = createECDH("prime256v1");
  sender.generateKeys();
  const publicKey = sender.getPublicKey();
  const sharedSecret = sender.computeSecret(receiver);
  const authInfo = Buffer.concat([text("WebPush: info\u0000"), receiver, publicKey]);
  const ikm = Buffer.from(hkdfSync("sha256", sharedSecret, auth, authInfo, 32));
  const salt = randomBytes(16);
  const contentEncryptionKey = Buffer.from(
    hkdfSync("sha256", ikm, salt, text("Content-Encoding: aes128gcm\u0000"), 16)
  );
  const nonce = Buffer.from(hkdfSync("sha256", ikm, salt, text("Content-Encoding: nonce\u0000"), 12));
  // 0x02 indicates the final record in the aes128gcm encoding.
  const plaintext = Buffer.concat([text(payload), Buffer.from([2])]);
  const cipher = createCipheriv("aes-128-gcm", contentEncryptionKey, nonce);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final(), cipher.getAuthTag()]);
  const recordSize = Buffer.alloc(4);
  recordSize.writeUInt32BE(4096);
  return Buffer.concat([salt, recordSize, Buffer.from([publicKey.length]), publicKey, ciphertext]);
}

function vapidJwt(endpoint: string): string {
  const publicKey = webPushPublicKey();
  const privateKeyString = process.env.WEB_PUSH_VAPID_PRIVATE_KEY;
  const subject = process.env.WEB_PUSH_VAPID_SUBJECT;
  if (!publicKey || !privateKeyString || !subject || !/^(mailto:|https:\/\/)/.test(subject)) {
    throw new Error("Web Push VAPID configuration is incomplete");
  }
  const key = decode(publicKey);
  const privateKey = decode(privateKeyString);
  if (privateKey.length !== 32) throw new Error("Invalid VAPID private key");
  const keyObject = createPrivateKey({
    key: {
      kty: "EC",
      crv: "P-256",
      x: encode(key.subarray(1, 33)),
      y: encode(key.subarray(33, 65)),
      d: encode(privateKey),
    },
    format: "jwk",
  });
  const url = new URL(endpoint);
  const header = Buffer.from(JSON.stringify({ typ: "JWT", alg: "ES256" })).toString("base64url");
  const claims = Buffer.from(
    JSON.stringify({
      aud: url.origin,
      exp: Math.floor(Date.now() / 1000) + 3600,
      sub: subject,
    })
  ).toString("base64url");
  const unsigned = `${header}.${claims}`;
  const signer = createSign("SHA256");
  signer.update(unsigned);
  signer.end();
  const signature = signer.sign({ key: keyObject, dsaEncoding: "ieee-p1363" }).toString("base64url");
  return `${unsigned}.${signature}`;
}

export async function sendBrowserPush(
  sub: BrowserPushSubscription,
  payload: {
    notificationId: number;
    companyId: number;
    title: string;
  }
): Promise<number> {
  if (!validateBrowserSubscription(sub)) throw new Error("Invalid push subscription");
  const publicKey = webPushPublicKey();
  if (!publicKey) throw new Error("Web Push is not configured");
  // Push contents are intentionally privacy-safe; full details remain behind
  // authenticated, company-scoped inbox APIs after opening the app.
  const body = seal(
    JSON.stringify({
      title: "Dakzo Systems",
      body: payload.title.slice(0, 100),
      tag: `dakzo-${payload.notificationId}`,
      notificationId: payload.notificationId,
      companyId: payload.companyId,
    }),
    sub.p256dh,
    sub.auth
  );
  if (body.length > 4096) throw new Error("Push payload exceeds record size");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetch(sub.endpoint, {
      method: "POST",
      redirect: "error",
      signal: controller.signal,
      headers: {
        TTL: "86400",
        Urgency: "normal",
        "Content-Type": "application/octet-stream",
        "Content-Encoding": "aes128gcm",
        Authorization: `vapid t=${vapidJwt(sub.endpoint)}, k=${publicKey}`,
      },
      body: new Uint8Array(body).buffer,
    });
    // Do not return/log the endpoint or encrypted subscription secrets.
    return response.status;
  } finally {
    clearTimeout(timeout);
  }
}
