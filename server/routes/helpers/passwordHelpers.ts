import bcrypt from "bcryptjs";
import { randomBytes } from "crypto";

const BCRYPT_SALT_ROUNDS = 12;

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_SALT_ROUNDS);
}

export function isLegacySHA256Hash(hash: string): boolean {
  return hash.length === 64 && /^[a-f0-9]+$/i.test(hash);
}

export async function verifyPassword(
  password: string,
  hash: string
): Promise<{ valid: boolean; needsMigration: boolean }> {
  // Production has no legacy SHA-256 user credentials. Refuse obsolete hashes
  // instead of falling back to a fast, unsalted password comparison.
  if (isLegacySHA256Hash(hash)) return { valid: false, needsMigration: false };
  const isValid = await bcrypt.compare(password, hash);
  return { valid: isValid, needsMigration: false };
}

/**
 * bcrypt-only verification for privileged confirmations (manager discount approvals).
 * Legacy SHA-256 hashes are refused rather than compared with a weak digest, so the
 * approval path never touches the legacy fallback. Affected managers reset their
 * password once and can approve again.
 */
export async function verifyPasswordBcryptOnly(password: string, hash: string): Promise<boolean> {
  if (isLegacySHA256Hash(hash)) return false;
  return bcrypt.compare(password, hash);
}

let dummyPasswordHash: Promise<string> | null = null;

/** A bcrypt hash of a random value at the same cost as real credentials, made once on first use. */
function getDummyPasswordHash(): Promise<string> {
  dummyPasswordHash ??= bcrypt.hash(randomBytes(18).toString("base64url"), BCRYPT_SALT_ROUNDS);
  return dummyPasswordHash;
}

/**
 * Sign-in password check that costs the same whether or not the username
 * exists: an unknown user is compared against a dummy hash, so the response
 * time no longer tells a caller which usernames are real.
 */
export async function verifyLoginPassword(
  password: string,
  storedHash: string | null | undefined,
  compare: (password: string, hash: string) => Promise<boolean> = (candidate, hash) =>
    verifyPassword(candidate, hash).then((result) => result.valid)
): Promise<boolean> {
  if (!storedHash) {
    await compare(password, await getDummyPasswordHash());
    return false;
  }
  return compare(password, storedHash);
}
