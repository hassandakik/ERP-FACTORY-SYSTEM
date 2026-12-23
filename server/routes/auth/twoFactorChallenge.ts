/**
 * The pending second-factor step of a password sign-in.
 *
 * When a user who must use two-factor sign-in gives the right password, the
 * session is regenerated and holds only `pendingTwoFactor`: no userId, so
 * requireAuth still treats it as signed out. POST /api/auth/2fa/* then accept
 * an authenticator code (or a recovery code, or enrolment for someone who has
 * none yet) and issue the real session. A pending step expires after ten
 * minutes or five wrong codes, after which the password must be given again.
 */
import type { Request } from "express";
import { storage } from "../../storage";
import { isTwoFactorEnabled, isTwoFactorRequired } from "../../services/security/twoFactorPolicy";
import { getTwoFactorEnrollment } from "../../services/security/twoFactorStore";

export const PENDING_TWO_FACTOR_TTL_MS = 10 * 60 * 1000;
export const PENDING_TWO_FACTOR_MAX_ATTEMPTS = 5;

export type PendingTwoFactor = NonNullable<Request["session"]["pendingTwoFactor"]>;

export interface SecondFactorChallengeResponse {
  twoFactorRequired: true;
  /** True when the user has no authenticator app yet and must set one up now. */
  enrollmentRequired: boolean;
}

function sessionCall(req: Request, method: "regenerate" | "save"): Promise<void> {
  return new Promise<void>((resolve, reject) => req.session[method]((error) => (error ? reject(error) : resolve())));
}

/** The roles a user holds across every company. */
export async function rolesOfUser(userId: string): Promise<string[]> {
  return (await storage.getUserCompaniesWithRoles(userId)).map((row) => row.role);
}

/**
 * Starts the second-factor step when this user needs one, and returns the
 * answer the login route sends; null when the password alone is enough.
 */
export async function beginSecondFactorIfRequired(
  req: Request,
  user: { id: string; username: string },
  personal: boolean
): Promise<SecondFactorChallengeResponse | null> {
  if (!isTwoFactorEnabled()) return null;
  const [roles, enrollment] = await Promise.all([rolesOfUser(user.id), getTwoFactorEnrollment(user.id)]);
  if (!isTwoFactorRequired({ roles, enrolled: Boolean(enrollment) })) return null;

  await sessionCall(req, "regenerate");
  req.session.pendingTwoFactor = {
    userId: user.id,
    username: user.username,
    personal,
    startedAt: Date.now(),
    attempts: 0,
    enrolled: Boolean(enrollment),
  };
  await sessionCall(req, "save");
  return { twoFactorRequired: true, enrollmentRequired: !enrollment };
}

/** The pending step, or null when there is none or it has lapsed (and is then cleared). */
export function readPendingTwoFactor(req: Request, now = Date.now()): PendingTwoFactor | null {
  const pending = req.session.pendingTwoFactor;
  if (!pending) return null;
  const lapsed =
    !isTwoFactorEnabled() ||
    !Number.isFinite(pending.startedAt) ||
    now - pending.startedAt > PENDING_TWO_FACTOR_TTL_MS ||
    pending.attempts >= PENDING_TWO_FACTOR_MAX_ATTEMPTS;
  if (lapsed) {
    delete req.session.pendingTwoFactor;
    return null;
  }
  return pending;
}

/** Counts a wrong code; returns how many tries remain before the step ends. */
export function recordPendingFailure(req: Request, pending: PendingTwoFactor): number {
  pending.attempts += 1;
  const remaining = Math.max(0, PENDING_TWO_FACTOR_MAX_ATTEMPTS - pending.attempts);
  if (remaining === 0) delete req.session.pendingTwoFactor;
  return remaining;
}
