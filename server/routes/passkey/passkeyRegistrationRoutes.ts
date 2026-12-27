// Extracted from ./passkeyRoutes.ts
import type { Express, Request, Response } from "express";
import { sendHttpError } from "../../lib/httpHandlers";
import { generateRegistrationOptions, verifyRegistrationResponse } from "@simplewebauthn/server";
import { requireAuth } from "../../auth";
import { validateRequest } from "../../lib/validateRequest";
import { getRpID, getRpOrigins, requireFreshPasswordProof } from "./passkeyRoutesHelpers";
import { getSessionUserId } from "../../lib/requestContext";
import { raiseAccountSecurityAlert } from "../../services/security/accountSecurityAlerts";
import {
  registerOptionsInput,
  existingPasskeys,
  registerVerifyInput,
  savePasskey,
} from "../../services/passkey/passkeyRegistrationData";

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
        sendHttpError(res, err);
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
        sendHttpError(res, err);
      }
    }
  );
}
