/**
 * Second step of a password sign-in for users who must use two-factor
 * sign-in (server/services/security/twoFactorPolicy.ts):
 *
 *   POST /api/auth/2fa/enroll/start    secret + otpauth:// link for a user with no authenticator yet
 *   POST /api/auth/2fa/enroll/confirm  first code from the app; saves it, signs in, returns recovery codes
 *   POST /api/auth/2fa/verify          code (or a recovery code) for an enrolled user; signs in
 *
 * All three need the pending step a correct password starts (twoFactorChallenge.ts).
 * Wrong codes count against the pending step, against the account (the same
 * shared lockout as passwords, under a separate key) and against the address.
 */
import type { Express, Request, RequestHandler, Response } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { HttpError } from "../../lib/httpError";
import { sendHttpError } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { emptyQuery, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { storage } from "../../storage";
import { clientAddressRateLimitKey } from "../../security/clientAddress";
import { loginFailureLockout } from "../../security/loginFailureLockout";
import { sharedRateLimitStore } from "../../security/postgresRateLimitStore";
import { generateTotpSecret, totpProvisioningUri, verifyTotp } from "../../security/totp";
import {
  generateRecoveryCodes,
  hashRecoveryCode,
  openTwoFactorSecret,
  sealTwoFactorSecret,
} from "../../security/twoFactorSecretBox";
import {
  claimTotpStep,
  consumeRecoveryCode,
  countUnusedRecoveryCodes,
  getTwoFactorEnrollment,
  saveTwoFactorEnrollment,
} from "../../services/security/twoFactorStore";
import { raiseAccountSecurityAlert } from "../../services/security/accountSecurityAlerts";
import { completePasswordSignIn } from "./coreAuthRoutes";
import { readPendingTwoFactor, recordPendingFailure, type PendingTwoFactor } from "./twoFactorChallenge";

export const TWO_FACTOR_ISSUER = "Dakzo ERP";

const twoFactorRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: clientAddressRateLimitKey,
  store: sharedRateLimitStore("two-factor"),
  passOnStoreError: true,
  handler: (_req, res) => res.status(429).json({ message: "Too many attempts. Please try again later." }),
});
// Named so the route snapshots (config/route-manifest.json) record it by name.
export const limitTwoFactorAttempts: RequestHandler = (req, res, next) => twoFactorRateLimiter(req, res, next);

const enrollStartInput = {
  query: emptyQuery,
  body: z.union([z.undefined(), z.strictObject({})]),
} satisfies RequestSchemas;
const codeInput = {
  query: emptyQuery,
  body: z.strictObject({ code: z.string().max(32) }),
} satisfies RequestSchemas;
const verifyInput = {
  query: emptyQuery,
  body: z.union([z.strictObject({ code: z.string().max(32) }), z.strictObject({ recoveryCode: z.string().max(64) })]),
} satisfies RequestSchemas;

/** The account lockout keeps second-factor failures apart from password failures. */
const lockoutKey = (pending: PendingTwoFactor) => `two-factor:${pending.username}`;

function signInExpired(res: Response) {
  return res.status(401).json({
    message: "Your sign-in has expired. Please enter your username and password again.",
    code: "TWO_FACTOR_SIGN_IN_EXPIRED",
  });
}

async function refuseCode(req: Request, res: Response, pending: PendingTwoFactor) {
  if (await loginFailureLockout.recordFailure(lockoutKey(pending))) {
    raiseAccountSecurityAlert(req, { event: "TWO_FACTOR_LOCKED", userId: pending.userId, username: pending.username });
  }
  const attemptsRemaining = recordPendingFailure(req, pending);
  return res.status(401).json({
    message: "That code is not correct.",
    code: "TWO_FACTOR_CODE_INVALID",
    attemptsRemaining,
  });
}

/** The pending step for a request, refusing when it is missing, lapsed or the account is locked. */
async function pendingOrRefuse(req: Request, res: Response): Promise<PendingTwoFactor | null> {
  const pending = readPendingTwoFactor(req);
  if (!pending) {
    signInExpired(res);
    return null;
  }
  if ((await loginFailureLockout.remainingLockMs(lockoutKey(pending))) > 0) {
    delete req.session.pendingTwoFactor;
    res.status(429).json({
      message: "Too many wrong codes for this account. Please try again later.",
      code: "TWO_FACTOR_LOCKED",
    });
    return null;
  }
  return pending;
}

/** Issues the real session once the second factor is accepted. */
async function finishSignIn(
  req: Request,
  res: Response,
  pending: PendingTwoFactor,
  extra: Record<string, unknown> = {}
) {
  const user = await storage.getUser(pending.userId);
  if (!user || !user.active) {
    delete req.session.pendingTwoFactor;
    return res.status(403).json({ message: "Account is inactive" });
  }
  await loginFailureLockout.recordSuccess(lockoutKey(pending));
  await completePasswordSignIn(req, res, user, pending.personal, extra);
}

type PendingSignIn = NonNullable<Awaited<ReturnType<typeof pendingOrRefuse>>>;
type PendingHandler = (req: Request, res: Response, pending: PendingSignIn) => Promise<unknown>;

/** Runs a second-step handler for the sign-in waiting on this session; refuses when there is none. */
function forPendingSignIn(action: string, handler: PendingHandler) {
  return async (req: Request, res: Response) => {
    try {
      const pending = await pendingOrRefuse(req, res);
      if (!pending) return;
      await handler(req, res, pending);
    } catch (error: unknown) {
      logger.error(`[Auth] Two-factor ${action} failed:`, { error });
      // Never echo an unexpected error's text from a sign-in step.
      sendHttpError(res, error instanceof HttpError ? error : new HttpError(500, "Internal server error"));
    }
  };
}

function refuseAlreadyEnrolled(res: Response) {
  return res.status(409).json({ message: "An authenticator app is already set up.", code: "TWO_FACTOR_ENROLLED" });
}

async function startEnrollment(_req: Request, res: Response, pending: PendingSignIn) {
  if (pending.enrolled || (await getTwoFactorEnrollment(pending.userId))) return refuseAlreadyEnrolled(res);
  const secret = generateTotpSecret();
  pending.enrollmentSecret = sealTwoFactorSecret(secret);
  res.json({
    secret,
    accountName: pending.username,
    issuer: TWO_FACTOR_ISSUER,
    otpauthUri: totpProvisioningUri(secret, pending.username, TWO_FACTOR_ISSUER),
  });
}

async function confirmEnrollment(req: Request, res: Response, pending: PendingSignIn) {
  if (!pending.enrollmentSecret) {
    return res
      .status(400)
      .json({ message: "Start setting up the authenticator app first.", code: "TWO_FACTOR_NOT_STARTED" });
  }
  const step = verifyTotp(openTwoFactorSecret(pending.enrollmentSecret), req.body.code);
  if (step === null) return refuseCode(req, res, pending);

  const recoveryCodes = generateRecoveryCodes();
  const saved = await saveTwoFactorEnrollment({
    userId: pending.userId,
    secretCiphertext: pending.enrollmentSecret,
    confirmedStep: step,
    recoveryCodeHashes: recoveryCodes.map(hashRecoveryCode),
  });
  if (!saved) return refuseAlreadyEnrolled(res);
  logger.info("[Auth] Two-factor sign-in enrolled.", { userId: pending.userId });
  raiseAccountSecurityAlert(req, {
    event: "AUTHENTICATOR_ENROLLED",
    userId: pending.userId,
    username: pending.username,
  });
  await finishSignIn(req, res, pending, { recoveryCodes });
}

async function verifySecondStep(req: Request, res: Response, pending: PendingSignIn) {
  const enrollment = await getTwoFactorEnrollment(pending.userId);
  if (!enrollment) {
    return res
      .status(409)
      .json({ message: "Set up an authenticator app first.", code: "TWO_FACTOR_ENROLLMENT_REQUIRED" });
  }
  if ("recoveryCode" in req.body) return signInWithRecoveryCode(req, res, pending);

  const step = verifyTotp(openTwoFactorSecret(enrollment.secretCiphertext), req.body.code);
  // A code already used (or older than one used) is refused like a wrong one.
  if (step === null || step <= enrollment.lastUsedStep || !(await claimTotpStep(pending.userId, step))) {
    return refuseCode(req, res, pending);
  }
  await finishSignIn(req, res, pending);
}

async function signInWithRecoveryCode(req: Request, res: Response, pending: PendingSignIn) {
  if (!(await consumeRecoveryCode(pending.userId, hashRecoveryCode(req.body.recoveryCode)))) {
    return refuseCode(req, res, pending);
  }
  const recoveryCodesRemaining = await countUnusedRecoveryCodes(pending.userId);
  logger.warn("[Auth] Two-factor recovery code used.", { userId: pending.userId, recoveryCodesRemaining });
  raiseAccountSecurityAlert(req, { event: "RECOVERY_CODE_USED", userId: pending.userId, username: pending.username });
  return finishSignIn(req, res, pending, { recoveryCodesRemaining });
}

export function registerTwoFactorRoutes(app: Express) {
  const enrollStart = forPendingSignIn("enrolment start", startEnrollment);
  app.post("/api/auth/2fa/enroll/start", limitTwoFactorAttempts, validateRequest(enrollStartInput), enrollStart);
  const enrollConfirm = forPendingSignIn("enrolment confirm", confirmEnrollment);
  app.post("/api/auth/2fa/enroll/confirm", limitTwoFactorAttempts, validateRequest(codeInput), enrollConfirm);
  const verify = forPendingSignIn("verify", verifySecondStep);
  app.post("/api/auth/2fa/verify", limitTwoFactorAttempts, validateRequest(verifyInput), verify);
}
