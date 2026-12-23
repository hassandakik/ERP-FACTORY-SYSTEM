// Extracted from ./passkeyRoutes.ts
import type { NextFunction, Request, Response } from "express";
import { z } from "zod";

export function getRpID(req: Request): string {
  if (process.env.PASSKEY_RP_ID) return process.env.PASSKEY_RP_ID;
  return req.hostname || "localhost";
}

export function getRpOrigins(req: Request): string[] {
  if (process.env.PASSKEY_ORIGIN) return [process.env.PASSKEY_ORIGIN];
  const proto = (req.headers["x-forwarded-proto"] as string) || req.protocol || "https";
  const host = req.get("host") || "localhost";
  const origin = `${proto}://${host}`;
  const origins = [origin];
  if (host.startsWith("localhost") || host.startsWith("127.")) {
    origins.push("http://localhost:5000", "http://localhost:5173");
  }
  return origins;
}

// The browser's @simplewebauthn/browser startRegistration/startAuthentication
// output, which verifyRegistrationResponse/verifyAuthenticationResponse read.
export const credentialEnvelope = {
  id: z.string(),
  rawId: z.string(),
  authenticatorAttachment: z.string().optional(),
  clientExtensionResults: z.record(z.string(), z.unknown()),
  type: z.string(),
};

/** How long a password sign-in or confirmation lets the session manage passkeys. */
export const PASSKEY_MANAGEMENT_PROOF_MAX_AGE_MS = 5 * 60 * 1000;

function isRecent(timestamp: unknown, now: number): boolean {
  return (
    typeof timestamp === "number" &&
    Number.isFinite(timestamp) &&
    timestamp <= now &&
    now - timestamp <= PASSKEY_MANAGEMENT_PROOF_MAX_AGE_MS
  );
}

/**
 * Adding or removing a passkey needs proof of the account's password from the
 * last few minutes: the password sign-in itself, or POST /api/auth/confirm-password.
 * Without it, anyone holding a stolen session cookie could add their own
 * passkey and keep signing in after the password was changed.
 */
export function hasFreshPasswordProof(
  session: { passwordAuthenticatedAt?: number; passwordConfirmedAt?: number },
  now = Date.now()
): boolean {
  return isRecent(session.passwordAuthenticatedAt, now) || isRecent(session.passwordConfirmedAt, now);
}

export function requireFreshPasswordProof(req: Request, res: Response, next: NextFunction) {
  if (hasFreshPasswordProof(req.session)) return next();
  return res.status(403).json({
    message: "Password confirmation required",
    code: "SESSION_PASSWORD_CONFIRMATION_REQUIRED",
  });
}
