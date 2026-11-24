import { createHash, createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { TemplateError } from "./templateAccess";
const key = (secret: string) =>
  createHash("sha256")
    .update("report-account-cursor-v1\0" + secret)
    .digest();
export function accountCursor(secret: string, scope: unknown, after: number) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key(secret), iv, { authTagLength: 16 });
  cipher.setAAD(Buffer.from(JSON.stringify(scope)));
  const payload = Buffer.concat([
    cipher.update(JSON.stringify({ after, expires: Date.now() + 15 * 60000 })),
    cipher.final(),
  ]);
  return Buffer.concat([iv, cipher.getAuthTag(), payload]).toString("base64url");
}
export function readAccountCursor(secret: string, scope: unknown, cursor: string | null) {
  if (!cursor) return 0;
  const invalid = () => {
    throw new TemplateError("INVALID_REQUEST", "Invalid account cursor");
  };
  if (cursor.length > 2048 || !/^[A-Za-z0-9_-]+$/.test(cursor)) return invalid();
  try {
    const data = Buffer.from(cursor, "base64url");
    if (data.length <= 28 || data.toString("base64url") !== cursor) return invalid();
    const decipher = createDecipheriv("aes-256-gcm", key(secret), data.subarray(0, 12), { authTagLength: 16 });
    decipher.setAAD(Buffer.from(JSON.stringify(scope)));
    decipher.setAuthTag(data.subarray(12, 28));
    const decoded = JSON.parse(Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString("utf8"));
    if (
      !Number.isSafeInteger(decoded.after) ||
      decoded.after < 1 ||
      !Number.isSafeInteger(decoded.expires) ||
      decoded.expires < Date.now()
    )
      return invalid();
    return decoded.after as number;
  } catch {
    return invalid();
  }
}
