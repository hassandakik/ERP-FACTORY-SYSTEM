import { isoBase64URL } from "@simplewebauthn/server/helpers";
import { db } from "../../db";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { emptyBody, emptyQuery, type RequestSchemas } from "../../lib/validateRequest";
import { credentialEnvelope } from "../../routes/passkey/passkeyRoutesHelpers";

export const registerOptionsInput = { query: emptyQuery, body: emptyBody } satisfies RequestSchemas;

export const registerVerifyInput = {
  query: emptyQuery,
  body: z.strictObject({
    ...credentialEnvelope,
    response: z.strictObject({
      clientDataJSON: z.string(),
      attestationObject: z.string(),
      authenticatorData: z.string().optional(),
      transports: z.array(z.string()).optional(),
      publicKeyAlgorithm: z.number().optional(),
      publicKey: z.string().optional(),
    }),
    deviceName: z.string().nullable().optional(),
  }),
} satisfies RequestSchemas;

/** The user's passkeys, so the browser does not register the same authenticator twice. */
export async function existingPasskeys(userId: string | number): Promise<{ id: string; type: "public-key" }[]> {
  const existingCreds = await db.execute(sql`SELECT credential_id FROM passkey_credentials WHERE user_id = ${userId}`);
  return existingCreds.rows.map((row) => ({ id: row.credential_id as string, type: "public-key" as const }));
}

export async function savePasskey(
  userId: string | number,
  credential: { id: string; publicKey: Uint8Array<ArrayBuffer>; counter: number },
  body: { deviceName?: string | null; response?: { transports?: string[] } }
) {
  const publicKey = isoBase64URL.fromBuffer(credential.publicKey);
  const deviceName = body.deviceName || null;
  const transports = JSON.stringify(body.response?.transports || []);
  await db.execute(sql`
    INSERT INTO passkey_credentials (user_id, credential_id, public_key, counter, device_name, transports, created_at)
    VALUES (${userId}, ${credential.id}, ${publicKey}, ${credential.counter}, ${deviceName}, ${transports}, NOW())
    ON CONFLICT (credential_id) DO NOTHING
  `);
}
