import type { Express, Request, Response } from "express";
import { randomBytes, randomUUID } from "crypto";
import { getErrorMessage } from "../../lib/httpHandlers";
import { resultRows } from "../../lib/queryResult";
import { generateAuthenticationOptions, verifyAuthenticationResponse } from "@simplewebauthn/server";
import { isoBase64URL } from "@simplewebauthn/server/helpers";
import { db } from "../../db";
import { sql, eq } from "drizzle-orm";
import { requireAuth } from "../../auth";
import { z } from "zod";
import { emptyBody, emptyQuery, stringIdParams, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { users } from "../../../shared/schema";
import { storage } from "../../storage";
import { clientAddress } from "../../security/clientAddress";
import { credentialEnvelope, getRpID, getRpOrigins } from "./passkeyRoutesHelpers";
import { registerPasskeyRegistrationRoutes } from "./passkeyRegistrationRoutes";
import { getSessionUserId } from "../../lib/requestContext";

// Public: the login page asks for options before anyone is signed in.
const authenticateOptionsInput = {
  query: emptyQuery,
  body: z.union([z.undefined(), z.strictObject({ username: z.string().optional() })]),
} satisfies RequestSchemas;

const authenticateVerifyInput = {
  query: emptyQuery,
  body: z.strictObject({
    ...credentialEnvelope,
    response: z.strictObject({
      clientDataJSON: z.string(),
      authenticatorData: z.string(),
      signature: z.string(),
      userHandle: z.string().optional(),
    }),
  }),
} satisfies RequestSchemas;

const deletePasskeyInput = { params: stringIdParams, query: emptyQuery, body: emptyBody } satisfies RequestSchemas;

/**
 * user_company_roles rows carry no company name; kept as the defensive read
 * it always was.
 */
function sessionCompanyName(fc: object): string | null {
  const companyName = "companyName" in fc ? fc.companyName : undefined;
  return typeof companyName === "string" && companyName ? companyName : null;
}

export function registerPasskeyRoutes(app: Express) {
  registerPasskeyRegistrationRoutes(app);

  registerAuthenticationOptions(app);
  registerPasskeyAuthentication(app);

  // ── List passkeys for current user ───────────────────────────────────────
  app.get("/api/auth/passkey/list", requireAuth, async (req: Request, res: Response) => {
    try {
      const userId = getSessionUserId(req);
      const rows = await db.execute(sql`
        SELECT id, device_name, created_at FROM passkey_credentials
        WHERE user_id = ${userId} ORDER BY created_at DESC
      `);
      res.json(rows.rows);
    } catch (err: unknown) {
      res.status(500).json({ message: getErrorMessage(err) });
    }
  });

  // ── Delete a passkey ─────────────────────────────────────────────────────
  app.delete(
    "/api/auth/passkey/:id",
    requireAuth,
    validateRequest(deletePasskeyInput),
    async (req: Request, res: Response) => {
      try {
        const userId = getSessionUserId(req);
        await db.execute(sql`
        DELETE FROM passkey_credentials
        WHERE id = ${parseInt(req.params.id)} AND user_id = ${userId}
      `);
        res.json({ ok: true });
      } catch (err: unknown) {
        res.status(500).json({ message: getErrorMessage(err) });
      }
    }
  );
}

async function startPasskeySession(req: Request, userId: string, username: string) {
  // Resolve authorization context before session regeneration. The challenge
  // has already been verified, and no authenticated state is written until a
  // fresh session ID has been issued.
  const userCompanies = await storage.getUserCompaniesWithRoles(userId);

  await new Promise<void>((resolve, reject) => {
    req.session.regenerate((err) => {
      if (err) reject(err);
      else resolve();
    });
  });

  req.session.userId = userId;
  req.session.hmdPersonalLogin = userId;
  req.session.username = username;
  req.session.csrfToken = randomBytes(32).toString("hex");
  req.session.companyRevision = randomUUID();
  req.session.ip = clientAddress(req);
  req.session.userAgent = req.headers["user-agent"] || null;
  req.session.loginAt = new Date().toISOString();

  if (userCompanies.length > 0) {
    const fc = userCompanies[0];
    req.session.currentCompanyId = fc.companyId;
    req.session.currentRole = fc.role;
    req.session.currentLocationId = fc.assignedLocationId;
    req.session.currentPOSStation = fc.posStation;
    req.session.cashAccountId = fc.cashAccountId;
    req.session.canSellNegativeStock = fc.canSellNegativeStock;
    req.session.daybookEditDays = fc.daybookEditDays;
    req.session.canAccessCustomers = fc.canAccessCustomers;
    req.session.canDeleteRecords = fc.canDeleteRecords;
    req.session.currentCompanyName = sessionCompanyName(fc);
  }
}

function registerAuthenticationOptions(app: Express) {
  // ── Authentication options (public — no session needed) ──────────────────
  app.post(
    "/api/auth/passkey/authenticate/options",
    validateRequest(authenticateOptionsInput),
    async (req: Request, res: Response) => {
      try {
        const { username } = req.body || {};

        let allowCredentials: { id: string; type: "public-key" }[] = [];
        if (username) {
          const userRow = await db.execute(sql`SELECT id FROM users WHERE username = ${username} LIMIT 1`);
          if (userRow.rows.length > 0) {
            const uid = userRow.rows[0].id;
            const creds = await db.execute(sql`SELECT credential_id FROM passkey_credentials WHERE user_id = ${uid}`);
            allowCredentials = creds.rows.map((r) => ({
              id: r.credential_id as string,
              type: "public-key" as const,
            }));
          }
        }

        const options = await generateAuthenticationOptions({
          rpID: getRpID(req),
          allowCredentials,
          userVerification: "preferred",
        });

        req.session.passkeyChallenge = options.challenge;
        res.json(options);
      } catch (err: unknown) {
        res.status(500).json({ message: getErrorMessage(err) });
      }
    }
  );
}

function registerPasskeyAuthentication(app: Express) {
  // ── Authentication verify ────────────────────────────────────────────────
  app.post(
    "/api/auth/passkey/authenticate/verify",
    validateRequest(authenticateVerifyInput),
    async (req: Request, res: Response) => {
      try {
        const challenge = req.session.passkeyChallenge;
        if (!challenge) return res.status(400).json({ message: "No challenge in session" });

        const credId = req.body.id;
        const credRow = await db.execute(sql`
        SELECT pc.*, u.id as uid, u.username
        FROM passkey_credentials pc
        JOIN users u ON u.id = pc.user_id
        WHERE pc.credential_id = ${credId}
        LIMIT 1
      `);

        if (credRow.rows.length === 0) {
          return res.status(400).json({ message: "Passkey not found" });
        }

        const cred = resultRows<{
          credential_id: string;
          public_key: string;
          counter: number;
          transports: string | null;
          uid: string;
          username: string;
        }>(credRow)[0];

        const verification = await verifyAuthenticationResponse({
          response: req.body,
          expectedChallenge: challenge,
          expectedOrigin: getRpOrigins(req),
          expectedRPID: getRpID(req),
          credential: {
            id: cred.credential_id as string,
            publicKey: isoBase64URL.toBuffer(cred.public_key),
            counter: cred.counter,
            transports: JSON.parse(cred.transports || "[]"),
          },
        });

        if (!verification.verified) {
          return res.status(400).json({ message: "Passkey verification failed" });
        }

        const userId: string = String(cred.uid);
        const [userRecord] = await db.select().from(users).where(eq(users.id, userId));
        if (!userRecord) return res.status(401).json({ message: "User not found" });
        // Same rule as the password login: an inactive account cannot sign in.
        if (!userRecord.active) return res.status(403).json({ message: "Account is inactive" });

        await db.execute(sql`
        UPDATE passkey_credentials SET counter = ${verification.authenticationInfo.newCounter}
        WHERE credential_id = ${credId}
      `);
        await startPasskeySession(req, userId, cred.username);

        const { password: _pw, ...userWithoutPassword } = userRecord;
        await new Promise<void>((resolve, reject) => {
          req.session.save((err) => {
            if (err) reject(err);
            else resolve();
          });
        });
        res.json({ ...userWithoutPassword, currentRole: req.session.currentRole ?? null });
      } catch (err: unknown) {
        res.status(500).json({ message: getErrorMessage(err) });
      }
    }
  );
}
