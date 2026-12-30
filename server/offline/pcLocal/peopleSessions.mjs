/**
 * Full offline mode, office main PC: the cloud sessions of the people who
 * signed in on this PC. Each person's work is delivered under their own cloud
 * account, so the cloud checks their own role and records their own name.
 *
 * The session cookie is kept in the PC's local database, sealed with a key only
 * the desktop app holds (the operating system's protected storage); a password
 * is never kept, only its bcrypt hash for signing in without internet.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

const keyOf = (secret) => createHash("sha256").update(`pc-people-sessions|${secret}`).digest();

export function sealCookie(secret, cookie) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyOf(secret), iv);
  const sealed = Buffer.concat([cipher.update(cookie, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), sealed]).toString("base64");
}

/** The cookie, or null when it was sealed with another key or changed. */
export function openCookie(secret, text) {
  try {
    const bytes = Buffer.from(text, "base64");
    const decipher = createDecipheriv("aes-256-gcm", keyOf(secret), bytes.subarray(0, 12), { authTagLength: 16 });
    decipher.setAuthTag(bytes.subarray(12, 28));
    return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

export const PEOPLE_SESSIONS_SQL = String.raw`
-- Office main PC: the cloud session of each person who signed in here (cookie sealed by the app's own key).
CREATE TABLE IF NOT EXISTS pc_local.cloud_sessions (
  user_id text PRIMARY KEY,
  sealed_cookie text NOT NULL,
  -- The cloud no longer accepts it: the person signs in here again.
  expired boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- The bytes of a recorded request's body (a file upload), until it is delivered.
CREATE TABLE IF NOT EXISTS pc_local.request_files (
  operation_id uuid PRIMARY KEY REFERENCES pc_local.outbox (operation_id) ON DELETE CASCADE,
  content bytea NOT NULL
);
`;

export async function savePersonSession(client, secret, userId, cookie) {
  await client.query(
    `INSERT INTO pc_local.cloud_sessions (user_id, sealed_cookie) VALUES ($1, $2)
     ON CONFLICT (user_id) DO UPDATE SET sealed_cookie = EXCLUDED.sealed_cookie, expired = false, updated_at = now()`,
    [userId, sealCookie(secret, cookie)]
  );
}

/** @returns {Promise<Array<{ userId: string, cookie: string }>>} the people whose session the cloud still accepted when last used */
export async function readPeopleSessions(client, secret) {
  const { rows } = await client.query(
    "SELECT user_id, sealed_cookie FROM pc_local.cloud_sessions WHERE NOT expired ORDER BY user_id"
  );
  return rows.flatMap((row) => {
    const cookie = openCookie(secret, row.sealed_cookie);
    return cookie ? [{ userId: String(row.user_id), cookie }] : [];
  });
}

export async function markPersonSessionExpired(client, userId) {
  await client.query("UPDATE pc_local.cloud_sessions SET expired = true, updated_at = now() WHERE user_id = $1", [
    userId,
  ]);
}
