import type { Express, Request, RequestHandler, Response } from "express";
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
import { credentialEnvelope, getRpID, getRpOrigins, requireFreshPasswordProof } from "./passkeyRoutesHelpers";
import rateLimit from "express-rate-limit";
import { clientAddressRateLimitKey } from "../../security/clientAddress";
import { sharedRateLimitStore } from "../../security/postgresRateLimitStore";
import { registerPasskeyRegistrationRoutes } from "./passkeyRegistrationRoutes";
import { getSessionUserId } from "../../lib/requestContext";
import { raiseAccountSecurityAlert } from "../../services/security/accountSecurityAlerts";
import { isTwoFactorEnabled, isTwoFactorRequired } from "../../services/security/twoFactorPolicy";
import { getTwoFactorEnrollment } from "../../services/security/twoFactorStore";
import { rolesOfUser } from "../auth/twoFactorChallenge";

async function mustUseSecondFactor(userId: string): Promise<boolean> {
  if (!isTwoFactorEnabled()) return false;
  const [roles, enrollment] = await Promise.all([rolesOfUser(userId), getTwoFactorEnrollment(userId)]);
  return isTwoFactorRequired({ roles, enrolled: Boolean(enrollment) });
}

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
 * Passkey sign-in gets the same per-address budget as the password sign-in
 * (POST /api/auth/login), shared across instances, so it is not a cheaper
 * endpoint to hammer.
 */
const passkeySignInRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: clientAddressRateLimitKey,
  store: sharedRateLimitStore("passkey-login"),
  passOnStoreError: true,
  handler: (_req, res) => res.status(429).json({ message: "Too many sign-in attempts. Please try again later." }),
});
// Named so the route snapshots (config/route-manifest.json) record it by name.
const limitPasskeySignIn: RequestHandler = (req, res, next) => passkeySignInRateLimiter(req, res, next);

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
    requireFreshPasswordProof,
    validateRequest(deletePasskeyInput),
    async (req: Request, res: Response) => {
      try {
        const userId = getSessionUserId(req);
        const removed = await db.execute(sql`
        DELETE FROM passkey_credentials
        WHERE id = ${parseInt(req.params.id)} AND user_id = ${userId}
      `);
        if ((removed.rowCount ?? 0) > 0) {
          raiseAccountSecurityAlert(req, {
            event: "PASSKEY_REMOVED",
            userId,
            username: req.session.username ?? userId,
          });
        }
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

type PasskeyCredentialRow = {
  credential_id: string;
  public_key: string;
  counter: number;
  transports: string | null;
  uid: string;
  username: string;
};

async function findPasskeyCredential(credId: string): Promise<PasskeyCredentialRow | undefined> {
  const credRow = await db.execute(sql`
    SELECT pc.*, u.id as uid, u.username
    FROM passkey_credentials pc
    JOIN users u ON u.id = pc.user_id
    WHERE pc.credential_id = ${credId}
    LIMIT 1
  `);
  return resultRows<PasskeyCredentialRow>(credRow)[0];
}

/** Why a verified passkey still cannot sign this user in, or null when it can. */
async function passkeySignInRefusal(
  userRecord: { id: string; active: boolean | null } | undefined,
  userVerified: boolean
): Promise<{ status: number; body: Record<string, string> } | null> {
  if (!userRecord) return { status: 401, body: { message: "User not found" } };
  // Same rule as the password login: an inactive account cannot sign in.
  if (!userRecord.active) return { status: 403, body: { message: "Account is inactive" } };
  // A passkey stands in for the second factor only when the device checked
  // who is holding it (fingerprint, face or PIN). Without that check, an
  // account that must use two-factor sign-in signs in with a password and code.
  if (!userVerified && (await mustUseSecondFactor(userRecord.id))) {
    return {
      status: 403,
      body: {
        message: "Unlock your passkey with your fingerprint, face or PIN, or sign in with your password and code.",
        code: "PASSKEY_USER_VERIFICATION_REQUIRED",
      },
    };
  }
  return null;
}

function registerPasskeyAuthentication(app: Express) {
  // ── Authentication verify ────────────────────────────────────────────────
  app.post(
    "/api/auth/passkey/authenticate/verify",
    limitPasskeySignIn,
    validateRequest(authenticateVerifyInput),
    async (req: Request, res: Response) => {
      try {
        const challenge = req.session.passkeyChallenge;
        if (!challenge) return res.status(400).json({ message: "No challenge in session" });
        // A challenge answers one sign-in attempt, successful or not, so a
        // captured assertion cannot be replayed against it.
        delete req.session.passkeyChallenge;

        const credId = req.body.id;
        const cred = await findPasskeyCredential(credId);
        if (!cred) return res.status(400).json({ message: "Passkey not found" });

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
        const refusal = await passkeySignInRefusal(userRecord, verification.authenticationInfo.userVerified);
        if (refusal) return res.status(refusal.status).json(refusal.body);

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
