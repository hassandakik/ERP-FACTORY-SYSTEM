/**
 * Managing authenticator-app two-step sign-in from a signed-in session
 * (Settings -> My Settings -> Two-step sign-in), and an admin reset:
 *
 *   GET    /api/auth/2fa/status                    whether this account has an authenticator, and whether it must
 *   POST   /api/auth/2fa/setup/start               a new secret + otpauth:// link (fresh password)
 *   POST   /api/auth/2fa/setup/confirm             first code from the app; saves it, returns recovery codes
 *   POST   /api/auth/2fa/recovery-codes            a current code; replaces every recovery code
 *   DELETE /api/auth/2fa                           a current code or recovery code; removes the authenticator
 *   DELETE /api/admin/users/:userId/two-factor     an admin removes another user's authenticator (lost phone)
 *
 * Everything that changes the authenticator needs proof of the password from
 * the last few minutes (requireFreshPasswordProof), so a stolen session cookie
 * cannot swap in an attacker's app. Changing or removing an existing one also
 * needs a current code from it. Wrong codes count against the same account
 * lockout as the sign-in step, and every change raises an account alert.
 */
import type { Express, Request, Response } from "express";
import { z } from "zod";
import { requireAuth, requireRole } from "../../auth";
import { logger } from "../../lib/logger";
import { emptyQuery, stringParam, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { loginFailureLockout } from "../../security/loginFailureLockout";
import { generateTotpSecret, totpProvisioningUri, verifyTotp } from "../../security/totp";
import {
  generateRecoveryCodes,
  hashRecoveryCode,
  openTwoFactorSecret,
  sealTwoFactorSecret,
} from "../../security/twoFactorSecretBox";
import { raiseAccountSecurityAlert } from "../../services/security/accountSecurityAlerts";
import { isTwoFactorEnabled, isTwoFactorRequired } from "../../services/security/twoFactorPolicy";
import {
  claimTotpStep,
  consumeRecoveryCode,
  getTwoFactorEnrollment,
  getTwoFactorStatus,
  replaceRecoveryCodes,
  resetTwoFactor,
  saveTwoFactorEnrollment,
} from "../../services/security/twoFactorStore";
import { storage } from "../../storage";
import { requireFreshPasswordProof } from "../passkey/passkeyRoutesHelpers";
import { rolesOfUser } from "./twoFactorChallenge";
import { limitTwoFactorAttempts, TWO_FACTOR_ISSUER } from "./twoFactorRoutes";
import { sendHttpError, UNEXPECTED_FAILURE } from "../../lib/httpHandlers";

/** How long a started setup waits for its first code. */
export const TWO_FACTOR_SETUP_TTL_MS = 10 * 60 * 1000;

const noBody = { query: emptyQuery, body: z.union([z.undefined(), z.strictObject({})]) } satisfies RequestSchemas;
const adminResetInput = { ...noBody, params: z.strictObject({ userId: stringParam }) } satisfies RequestSchemas;
const codeInput = { query: emptyQuery, body: z.strictObject({ code: z.string().max(32) }) } satisfies RequestSchemas;
const removeInput = {
  query: emptyQuery,
  body: z.union([z.strictObject({ code: z.string().max(32) }), z.strictObject({ recoveryCode: z.string().max(64) })]),
} satisfies RequestSchemas;

interface Account {
  userId: string;
  username: string;
}

async function signedInAccount(req: Request, res: Response): Promise<Account | null> {
  const userId = req.session.userId;
  const user = userId ? await storage.getUser(userId) : undefined;
  if (!user) {
    res.status(401).json({ message: "Not authenticated" });
    return null;
  }
  return { userId: user.id, username: user.username };
}

const lockoutKey = (account: Account) => `two-factor:${account.username}`;

/** Refuses while the account is locked by wrong codes; true when the request may go on. */
async function refuseIfLocked(res: Response, account: Account): Promise<boolean> {
  if ((await loginFailureLockout.remainingLockMs(lockoutKey(account))) <= 0) return false;
  res.status(429).json({
    message: "Too many wrong codes for this account. Please try again later.",
    code: "TWO_FACTOR_LOCKED",
  });
  return true;
}

/** A wrong code: counted against the account (raising the lock alert) and refused. Never 401, which signs out. */
async function refuseCode(req: Request, res: Response, account: Account) {
  if (await loginFailureLockout.recordFailure(lockoutKey(account))) {
    raiseAccountSecurityAlert(req, { event: "TWO_FACTOR_LOCKED", ...account });
  }
  return res.status(400).json({ message: "That code is not correct.", code: "TWO_FACTOR_CODE_INVALID" });
}

function refuseNotEnrolled(res: Response) {
  return res
    .status(409)
    .json({ message: "This account has no authenticator app set up.", code: "TWO_FACTOR_NOT_ENROLLED" });
}

/** Checks a code from the account's current app (spending its time step) or, when allowed, a recovery code. */
async function provesCurrentFactor(account: Account, body: { code?: string; recoveryCode?: string }) {
  if (body.recoveryCode !== undefined) {
    return consumeRecoveryCode(account.userId, hashRecoveryCode(body.recoveryCode));
  }
  const enrollment = await getTwoFactorEnrollment(account.userId);
  if (!enrollment || body.code === undefined) return false;
  const step = verifyTotp(openTwoFactorSecret(enrollment.secretCiphertext), body.code);
  return step !== null && step > enrollment.lastUsedStep && claimTotpStep(account.userId, step);
}

type AccountHandler = (req: Request, res: Response, account: Account) => Promise<unknown>;

function forAccount(action: string, handler: AccountHandler) {
  return async (req: Request, res: Response) => {
    try {
      const account = await signedInAccount(req, res);
      if (!account) return;
      await handler(req, res, account);
    } catch (error: unknown) {
      logger.error(`[Auth] Two-factor ${action} failed:`, { error });
      sendHttpError(res, error, UNEXPECTED_FAILURE);
    }
  };
}

async function status(_req: Request, res: Response, account: Account) {
  const [current, roles] = await Promise.all([getTwoFactorStatus(account.userId), rolesOfUser(account.userId)]);
  res.json({
    enrolled: current !== null,
    enabledAt: current?.enabledAt ?? null,
    recoveryCodesRemaining: current?.recoveryCodesRemaining ?? 0,
    signInEnforced: isTwoFactorEnabled(),
    requiredForAccount: isTwoFactorRequired({ roles, enrolled: false }),
  });
}

async function startSetup(req: Request, res: Response, account: Account) {
  if (await getTwoFactorEnrollment(account.userId)) {
    return res.status(409).json({ message: "An authenticator app is already set up.", code: "TWO_FACTOR_ENROLLED" });
  }
  const secret = generateTotpSecret();
  req.session.twoFactorSetup = { secret: sealTwoFactorSecret(secret), startedAt: Date.now() };
  res.json({
    secret,
    accountName: account.username,
    issuer: TWO_FACTOR_ISSUER,
    otpauthUri: totpProvisioningUri(secret, account.username, TWO_FACTOR_ISSUER),
  });
}

async function confirmSetup(req: Request, res: Response, account: Account) {
  const setup = req.session.twoFactorSetup;
  if (!setup || Date.now() - setup.startedAt > TWO_FACTOR_SETUP_TTL_MS) {
    delete req.session.twoFactorSetup;
    return res
      .status(400)
      .json({ message: "Start setting up the authenticator app first.", code: "TWO_FACTOR_NOT_STARTED" });
  }
  if (await refuseIfLocked(res, account)) return;
  const step = verifyTotp(openTwoFactorSecret(setup.secret), req.body.code);
  if (step === null) return refuseCode(req, res, account);

  const recoveryCodes = generateRecoveryCodes();
  const saved = await saveTwoFactorEnrollment({
    userId: account.userId,
    secretCiphertext: setup.secret,
    confirmedStep: step,
    recoveryCodeHashes: recoveryCodes.map(hashRecoveryCode),
  });
  delete req.session.twoFactorSetup;
  if (!saved) {
    return res.status(409).json({ message: "An authenticator app is already set up.", code: "TWO_FACTOR_ENROLLED" });
  }
  await loginFailureLockout.recordSuccess(lockoutKey(account));
  logger.info("[Auth] Two-factor sign-in set up from settings.", { userId: account.userId });
  raiseAccountSecurityAlert(req, { event: "AUTHENTICATOR_ENROLLED", ...account });
  res.json({ recoveryCodes });
}

async function newRecoveryCodes(req: Request, res: Response, account: Account) {
  if (!(await getTwoFactorEnrollment(account.userId))) return refuseNotEnrolled(res);
  if (await refuseIfLocked(res, account)) return;
  if (!(await provesCurrentFactor(account, { code: req.body.code }))) return refuseCode(req, res, account);
  const recoveryCodes = generateRecoveryCodes();
  if (!(await replaceRecoveryCodes(account.userId, recoveryCodes.map(hashRecoveryCode)))) {
    return refuseNotEnrolled(res);
  }
  await loginFailureLockout.recordSuccess(lockoutKey(account));
  raiseAccountSecurityAlert(req, { event: "RECOVERY_CODES_REPLACED", ...account });
  res.json({ recoveryCodes });
}

async function removeOwn(req: Request, res: Response, account: Account) {
  if (!(await getTwoFactorEnrollment(account.userId))) return refuseNotEnrolled(res);
  if (await refuseIfLocked(res, account)) return;
  if (!(await provesCurrentFactor(account, req.body))) return refuseCode(req, res, account);
  await resetTwoFactor(account.userId);
  await loginFailureLockout.recordSuccess(lockoutKey(account));
  logger.warn("[Auth] Two-factor sign-in removed by its user.", { userId: account.userId });
  raiseAccountSecurityAlert(req, { event: "AUTHENTICATOR_REMOVED", ...account });
  res.json({ removed: true });
}

async function adminReset(req: Request, res: Response, actor: Account) {
  const targetUserId = String(req.params.userId);
  if (targetUserId === actor.userId) {
    return res.status(400).json({
      message: "Use My Settings to remove your own authenticator app.",
      code: "TWO_FACTOR_RESET_SELF",
    });
  }
  const target = await storage.getUser(targetUserId);
  if (!target) return res.status(404).json({ message: "User not found" });
  if (!(await resetTwoFactor(target.id))) return refuseNotEnrolled(res);
  logger.warn("[Auth] Two-factor sign-in reset by an admin.", { userId: target.id, actorUserId: actor.userId });
  raiseAccountSecurityAlert(req, {
    event: "AUTHENTICATOR_RESET_BY_ADMIN",
    userId: target.id,
    username: target.username,
    actorUserId: actor.userId,
  });
  res.json({ removed: true });
}

export function registerTwoFactorAccountRoutes(app: Express) {
  app.get("/api/auth/2fa/status", requireAuth, forAccount("status", status));
  const fresh = [requireAuth, requireFreshPasswordProof, limitTwoFactorAttempts] as const;
  app.post("/api/auth/2fa/setup/start", ...fresh, validateRequest(noBody), forAccount("setup start", startSetup));
  app.post(
    "/api/auth/2fa/setup/confirm",
    ...fresh,
    validateRequest(codeInput),
    forAccount("setup confirm", confirmSetup)
  );
  app.post(
    "/api/auth/2fa/recovery-codes",
    ...fresh,
    validateRequest(codeInput),
    forAccount("recovery codes", newRecoveryCodes)
  );
  app.delete("/api/auth/2fa", ...fresh, validateRequest(removeInput), forAccount("removal", removeOwn));
  app.delete(
    "/api/admin/users/:userId/two-factor",
    requireAuth,
    requireRole("Admin"),
    requireFreshPasswordProof,
    validateRequest(adminResetInput),
    forAccount("admin reset", adminReset)
  );
}
