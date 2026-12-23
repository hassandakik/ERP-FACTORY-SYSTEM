import type { Express, Request, Response } from "express";
import bcrypt from "bcryptjs";
import rateLimit from "express-rate-limit";
import { randomBytes, randomUUID } from "crypto";

import { requireAuth } from "../../auth";
import { db } from "../../db";
import { getErrorMessage } from "../../lib/httpHandlers";
import { validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { z } from "zod";
import { logger } from "../../lib/logger";
import { storage } from "../../storage";
import { companies, loginHistory } from "@shared/schema";
import { eq } from "drizzle-orm";
import { logAudit, verifyPassword } from "../helpers/_helpers";
import { verifyLoginPassword } from "../helpers/passwordHelpers";
import { clientAddress, clientAddressRateLimitKey } from "../../security/clientAddress";
import { sharedRateLimitStore } from "../../security/postgresRateLimitStore";
import { loginFailureLockout } from "../../security/loginFailureLockout";
import { isMasterPasswordWindowActive } from "../helpers/masterPasswordPolicy";
import { raiseAccountSecurityAlert } from "../../services/security/accountSecurityAlerts";
import { registerCoreAuthSessionRoutes } from "./coreAuthSessionRoutes";
import { getSessionUserId } from "../../lib/requestContext";
import { beginSecondFactorIfRequired } from "./twoFactorChallenge";

const MASTER_PASSWORD = process.env.MASTER_PASSWORD;
const MASTER_PASSWORD_HASH: Promise<string> | null = MASTER_PASSWORD ? bcrypt.hash(MASTER_PASSWORD, 12) : null;
if (!MASTER_PASSWORD) logger.info("[Auth] Master-password login is disabled.");

/**
 * Login flood guard. Ten attempts per client IP per fifteen minutes is the
 * production budget and stays the default.
 *
 * It is tunable for the same reason API_RATE_LIMIT_* is: the browser smoke
 * suites sign in repeatedly from one address. The Phase 9 language sweep alone
 * launches a fresh browser — and so a fresh cookie jar and a real login — for
 * each of its three languages times three viewports, which spends nine of the
 * ten. One extra sign-in anywhere in the window returned 429, the harness had
 * no branch for a rejected login, and every later viewport then timed out
 * waiting for an app that was never going to render.
 *
 * Read as a direct process.env access so scripts/verify-env-documentation.mjs
 * can see it.
 */
function readPositiveInt(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw === "") return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

const LOGIN_RATE_LIMIT_WINDOW_MS = readPositiveInt(process.env.LOGIN_RATE_LIMIT_WINDOW_MS, 15 * 60 * 1000);
const LOGIN_RATE_LIMIT_MAX = readPositiveInt(process.env.LOGIN_RATE_LIMIT_MAX, 10);

const loginRateLimiter = rateLimit({
  windowMs: LOGIN_RATE_LIMIT_WINDOW_MS,
  max: LOGIN_RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  // The address Express resolves under `trust proxy`, not the client-written
  // left-most X-Forwarded-For entry, which let a client choose its own bucket.
  keyGenerator: clientAddressRateLimitKey,
  // One budget across app instances (audit 4.8); a store outage lets the request through.
  store: sharedRateLimitStore("login"),
  passOnStoreError: true,
  handler: (_req, res) => res.status(429).json({ message: "Too many login attempts. Please try again later." }),
});

// Missing or empty credentials still reach the handler's own messages.
const loginInput = {
  body: z.strictObject({ username: z.string().optional(), password: z.string().optional() }),
} satisfies RequestSchemas;

const confirmPasswordInput = {
  body: z.strictObject({ password: z.string().optional() }),
} satisfies RequestSchemas;

export function registerCoreAuthRoutes(app: Express) {
  app.post("/api/auth/login", loginRateLimiter, validateRequest(loginInput), async (req, res) => {
    try {
      const { username, password } = req.body;
      if (!username || !password) return res.status(400).json({ message: "Username and password are required" });

      if ((await loginFailureLockout.remainingLockMs(username)) > 0) {
        return res.status(429).json({
          message: "Too many failed sign-in attempts for this account. Please try again later.",
          code: "LOGIN_ACCOUNT_LOCKED",
        });
      }

      const { user, personal, usedMasterPassword, passwordValid } = await authenticatePassword(username, password);

      if (!user || (!passwordValid && !usedMasterPassword)) {
        await recordLoginFailure(req, username, user);
        return res.status(401).json({ message: "Invalid credentials" });
      }
      await loginFailureLockout.recordSuccess(username);

      if (usedMasterPassword) {
        auditMasterLogin(req, user);
      }

      if (!user.active) return res.status(403).json({ message: "Account is inactive" });

      await continuePasswordSignIn(req, res, user, personal);
    } catch (error: unknown) {
      logger.error("[Auth] Login error:", { error });
      res.status(500).json({ message: "Internal server error" });
    }
  });

  registerCoreAuthSessionRoutes(app);

  app.post("/api/auth/confirm-password", requireAuth, validateRequest(confirmPasswordInput), async (req, res) => {
    try {
      const { password } = req.body;
      if (!password || typeof password !== "string") return res.status(400).json({ message: "Password is required" });
      const user = await storage.getUser(getSessionUserId(req));
      if (!user) return res.status(401).json({ message: "User not found" });
      const { valid } = await verifyPassword(password, user.password);
      // Step-up re-authentication never accepts the emergency master password:
      // knowledge of the shared secret must not unlock sensitive or destructive
      // operations guarded by confirm-password on another user's behalf.
      if (!valid) return res.status(403).json({ message: "Incorrect password" });
      req.session.passwordConfirmedAt = Date.now();
      await new Promise<void>((resolve, reject) => req.session.save((error) => (error ? reject(error) : resolve())));
      res.json({ ok: true });
    } catch (error: unknown) {
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });
}

/** Counts a failed sign-in; the account is alerted when this failure locks it. */
async function recordLoginFailure(req: Request, username: string, user: SignInUser | undefined) {
  const lockedNow = await loginFailureLockout.recordFailure(username);
  if (!lockedNow || !user) return;
  raiseAccountSecurityAlert(req, { event: "ACCOUNT_LOCKED", userId: user.id, username: user.username });
}

async function authenticatePassword(username: string, password: string) {
  const user = await storage.getUserByUsername(username);
  // An unknown username is compared against a dummy hash so it costs as
  // much as a wrong password and the timing does not reveal real accounts.
  const passwordValid = await verifyLoginPassword(password, user?.password);
  // The expiry window is re-checked on every attempt so a long-lived
  // server stops honoring the emergency password the moment it lapses.
  const usedMasterPassword =
    !!user &&
    !passwordValid &&
    isMasterPasswordWindowActive() &&
    !!MASTER_PASSWORD_HASH &&
    (await bcrypt.compare(password, await MASTER_PASSWORD_HASH));
  return { user, passwordValid, usedMasterPassword, personal: passwordValid && !usedMasterPassword };
}

function auditMasterLogin(req: Request, user: NonNullable<Awaited<ReturnType<typeof storage.getUserByUsername>>>) {
  logger.warn(
    JSON.stringify({
      event: "master_password_login",
      severity: "SECURITY_WARNING",
      ts: new Date().toISOString(),
    })
  );
  const clientIpMaster = clientAddress(req);
  logAudit({
    userId: user.id,
    username: user.username,
    action: "update",
    tableName: "users",
    recordId: null,
    recordIdentifier: `MASTER_PASSWORD login as '${user.username}' from ${clientIpMaster}`,
    changes: null,
  }).catch((error: unknown) =>
    logger.error("[Auth] Master-password audit write failed:", { error: getErrorMessage(error) })
  );
  raiseAccountSecurityAlert(req, { event: "MASTER_PASSWORD_SIGN_IN", userId: user.id, username: user.username });
}

type SignInUser = NonNullable<Awaited<ReturnType<typeof storage.getUserByUsername>>>;

/**
 * Issues the authenticated session for a user whose password (and second
 * factor, when one is required) has been accepted, records the sign-in and
 * answers with the user. Shared by the password login and the two-factor step.
 */
/** Asks for the second step when the account needs one; otherwise signs the user in. */
async function continuePasswordSignIn(req: Request, res: Response, user: SignInUser, personal: boolean) {
  const secondFactor = await beginSecondFactorIfRequired(req, user, personal);
  if (secondFactor) {
    res.json(secondFactor);
    return;
  }
  await completePasswordSignIn(req, res, user, personal);
}

export async function completePasswordSignIn(
  req: Request,
  res: Response,
  user: SignInUser,
  personal: boolean,
  extra: Record<string, unknown> = {}
) {
  const { firstCompanyId, firstCompanyName } = await startUserSession(req, user, personal);
  recordLogin(req, user, firstCompanyId, firstCompanyName);
  const { password: _password, ...userWithoutPassword } = user;
  await new Promise<void>((resolve, reject) => {
    req.session.save((error) => (error ? reject(error) : resolve()));
  });
  res.json({ ...userWithoutPassword, ...extra });
}

async function startUserSession(
  req: Request,
  user: NonNullable<Awaited<ReturnType<typeof storage.getUserByUsername>>>,
  personal: boolean
) {
  const userCompanies = await storage.getUserCompaniesWithRoles(user.id);

  // getUserCompaniesWithRoles returns plain user_company_roles rows, which
  // carry no company name. Both reads below used to be `(row as any).companyName`
  // and so were always undefined: the session and login_history recorded no
  // company name at all. Resolve it the same way the company-switch route does.
  const firstCompanyId = userCompanies.length > 0 ? userCompanies[0].companyId : null;
  let firstCompanyName: string | null = null;
  if (firstCompanyId) {
    const [companyRow] = await db
      .select({ name: companies.name })
      .from(companies)
      .where(eq(companies.id, firstCompanyId))
      .limit(1);
    firstCompanyName = companyRow?.name ?? null;
  }

  await new Promise<void>((resolve, reject) => {
    req.session.regenerate((error) => (error ? reject(error) : resolve()));
  });

  req.session.userId = user.id;
  if (personal) {
    req.session.hmdPersonalLogin = user.id;
    // Proof of the account's own password, used to let this sign-in add a
    // passkey. The emergency master password never counts.
    req.session.passwordAuthenticatedAt = Date.now();
  }
  req.session.username = user.username;
  const clientIpForSession = clientAddress(req);
  const userAgentForSession = req.headers["user-agent"] || null;
  req.session.ip = clientIpForSession;
  req.session.userAgent = userAgentForSession;
  req.session.loginAt = new Date().toISOString();
  req.session.csrfToken = randomBytes(32).toString("hex");
  req.session.companyRevision = randomUUID();

  if (userCompanies.length > 0) {
    const firstCompany = userCompanies[0];
    req.session.currentCompanyId = firstCompany.companyId;
    req.session.currentRole = firstCompany.role;
    req.session.currentLocationId = firstCompany.assignedLocationId;
    req.session.currentPOSStation = firstCompany.posStation;
    req.session.cashAccountId = firstCompany.cashAccountId;
    req.session.canSellNegativeStock = firstCompany.canSellNegativeStock;
    req.session.posViewOnly = firstCompany.posViewOnly ?? false;
    req.session.daybookEditDays = firstCompany.daybookEditDays;
    req.session.canAccessCustomers = firstCompany.canAccessCustomers;
    req.session.canDeleteRecords = firstCompany.canDeleteRecords;
    req.session.currentCompanyName = firstCompanyName;
  }
  return { firstCompanyId, firstCompanyName };
}

function recordLogin(
  req: Request,
  user: NonNullable<Awaited<ReturnType<typeof storage.getUserByUsername>>>,
  firstCompanyId: number | null,
  firstCompanyName: string | null
) {
  const clientIp = clientAddress(req);
  const userAgentStr = req.headers["user-agent"] || "unknown";
  const loginCompanyId = firstCompanyId;
  const loginCompanyName = firstCompanyName;

  // Do not make an outbound request using a client-controlled IP value here.
  // Login history remains fully recorded; geo fields are intentionally left null.
  void (async () => {
    try {
      await db.insert(loginHistory).values({
        userId: user.id,
        username: user.username,
        companyId: loginCompanyId,
        companyName: loginCompanyName,
        ipAddress: clientIp,
        userAgent: userAgentStr,
        city: null,
        country: null,
      });
    } catch (error) {
      logger.error("Failed to record login history:", { error });
    }
  })();
}
