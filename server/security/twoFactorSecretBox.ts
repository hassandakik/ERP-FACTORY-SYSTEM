/**
 * Encryption at rest for authenticator-app secrets, and hashing for recovery
 * codes.
 *
 * A TOTP secret has to be readable by the server to check codes, so it is
 * stored encrypted (AES-256-GCM), never in plain text: a copy of the database
 * alone does not let anyone generate codes. The key is
 * TWO_FACTOR_ENCRYPTION_KEY when set (any long random string), otherwise one
 * derived from SESSION_SECRET. Changing whichever key is in use makes every
 * stored secret unreadable, so people must enrol again
 * (scripts/security/reset-two-factor.mjs).
 *
 * Recovery codes are only ever compared, so they are stored as SHA-256 hashes
 * of high-entropy random codes.
 */
import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from "node:crypto";
import { sha256Hex } from "../lib/sha256";

const VERSION = "v1";

function encryptionKey(env: NodeJS.ProcessEnv = process.env): Buffer {
  const dedicated = env.TWO_FACTOR_ENCRYPTION_KEY;
  if (dedicated && dedicated.length >= 32) {
    return createHash("sha256").update(dedicated).digest();
  }
  const sessionSecret = env.SESSION_SECRET;
  if (!sessionSecret) throw new Error("TWO_FACTOR_ENCRYPTION_KEY or SESSION_SECRET is required for two-factor sign-in");
  return Buffer.from(hkdfSync("sha256", sessionSecret, "erp-two-factor", "totp-secret-encryption", 32));
}

export function sealTwoFactorSecret(secret: string, env: NodeJS.ProcessEnv = process.env): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(env), iv, { authTagLength: 16 });
  const ciphertext = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return [
    VERSION,
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    ciphertext.toString("base64url"),
  ].join(".");
}

export function openTwoFactorSecret(sealed: string, env: NodeJS.ProcessEnv = process.env): string {
  const [version, iv, tag, ciphertext] = sealed.split(".");
  if (version !== VERSION || !iv || !tag || !ciphertext) throw new Error("Unrecognised two-factor secret format");
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(env), Buffer.from(iv, "base64url"), {
    authTagLength: 16,
  });
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(ciphertext, "base64url")), decipher.final()]).toString("utf8");
}

export const RECOVERY_CODE_COUNT = 10;

/** Ten codes like "K7QF-2M9X-HD4P": 60 random bits each, no look-alike characters. */
export function generateRecoveryCodes(count = RECOVERY_CODE_COUNT): string[] {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from({ length: count }, () => {
    const bytes = randomBytes(12);
    const chars = Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
    return `${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
  });
}

/** Case, spaces and dashes do not matter when a recovery code is typed. */
export function normalizeRecoveryCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function hashRecoveryCode(code: string): string {
  return sha256Hex(`erp-recovery:${normalizeRecoveryCode(code)}`);
}
