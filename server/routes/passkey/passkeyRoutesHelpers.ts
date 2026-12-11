// Extracted from ./passkeyRoutes.ts
import type { Request } from "express";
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
