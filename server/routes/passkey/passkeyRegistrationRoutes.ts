// Extracted from ./passkeyRoutes.ts
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { generateRegistrationOptions, verifyRegistrationResponse } from "@simplewebauthn/server";
import { isoBase64URL } from "@simplewebauthn/server/helpers";
import { db } from "../../db";
import { sql } from "drizzle-orm";
import { requireAuth } from "../../auth";
import { z } from "zod";
import { emptyBody, emptyQuery, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { credentialEnvelope, getRpID, getRpOrigins, requireFreshPasswordProof } from "./passkeyRoutesHelpers";
import { getSessionUserId } from "../../lib/requestContext";
import { raiseAccountSecurityAlert } from "../../services/security/accountSecurityAlerts";

const registerOptionsInput = { query: emptyQuery, body: emptyBody } satisfies RequestSchemas;

const registerVerifyInput = {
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
async function existingPasskeys(userId: string | number): Promise<{ id: string; type: "public-key" }[]> {
  const existingCreds = await db.execute(sql`SELECT credential_id FROM passkey_credentials WHERE user_id = ${userId}`);
  return existingCreds.rows.map((row) => ({ id: row.credential_id as string, type: "public-key" as const }));
}

async function savePasskey(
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

export function registerPasskeyRegistrationRoutes(app: Express) {
  // ── Registration options (logged-in user adding a passkey) ───────────────
  app.post(
    "/api/auth/passkey/register/options",
    requireAuth,
    requireFreshPasswordProof,
    validateRequest(registerOptionsInput),
    async (req: Request, res: Response) => {
      try {
        const userId = getSessionUserId(req);
        const username = req.session.username || String(userId);

        const excludeCredentials = await existingPasskeys(userId);
        const options = await generateRegistrationOptions({
          rpName: "Dakzo Systems",
          rpID: getRpID(req),
          userID: Buffer.from(String(userId)),
          userName: username,
          attestationType: "none",
          excludeCredentials,
          authenticatorSelection: {
            residentKey: "preferred",
            userVerification: "preferred",
          },
        });

        req.session.passkeyChallenge = options.challenge;
        res.json(options);
      } catch (err: unknown) {
        res.status(500).json({ message: getErrorMessage(err) });
      }
    }
  );

  // ── Registration verify ──────────────────────────────────────────────────
  app.post(
    "/api/auth/passkey/register/verify",
    requireAuth,
    requireFreshPasswordProof,
    validateRequest(registerVerifyInput),
    async (req: Request, res: Response) => {
      try {
        const userId = getSessionUserId(req);
        const challenge = req.session.passkeyChallenge;
        if (!challenge) return res.status(400).json({ message: "No challenge in session" });
        // One attempt per challenge, whatever its outcome.
        delete req.session.passkeyChallenge;

        const verification = await verifyRegistrationResponse({
          response: req.body,
          expectedChallenge: challenge,
          expectedOrigin: getRpOrigins(req),
          expectedRPID: getRpID(req),
        });

        if (!verification.verified || !verification.registrationInfo) {
          return res.status(400).json({ message: "Verification failed" });
        }

        await savePasskey(userId, verification.registrationInfo.credential, req.body);
        raiseAccountSecurityAlert(req, { event: "PASSKEY_ADDED", userId, username: req.session.username ?? userId });

        res.json({ verified: true });
      } catch (err: unknown) {
        res.status(500).json({ message: getErrorMessage(err) });
      }
    }
  );
}
