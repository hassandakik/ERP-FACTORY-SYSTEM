// Extracted from ./coreAuthRoutes.ts
import type { Express, Request, Response } from "express";

import { requireAuth, requireLogin, sessionCompanyUser } from "../../auth";
import { db } from "../../db";
import { getErrorMessage, sendHttpError } from "../../lib/httpHandlers";
import { requireSessionUserId } from "../../lib/sessionUser";
import { emptyBody, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { z } from "zod";
import { logger } from "../../lib/logger";
import { SESSION_COOKIE_NAME } from "../../services/security/sessionCookiePolicy";
import { storage } from "../../storage";
import { MIN_PASSWORD_LENGTH, isPasswordTooShort } from "@shared/passwordPolicy";
import {
  advanceCurrentSessionAfterPasswordChange,
  replacePasswordAndRevokeSessions,
} from "../../services/security/userPasswordChangeService";
import { users } from "@shared/schema";
import { eq } from "drizzle-orm";
import { hashPassword, verifyPassword } from "../helpers/_helpers";
import { apiError } from "@shared/i18n/serverMessages";
import { registerJnahOwnCorrectionMembershipRoute } from "./jnahOwnCorrectionMembershipRoute";

// Logout is public and must always succeed, so only the body shape is checked.
const logoutInput = { body: emptyBody } satisfies RequestSchemas;

const changeOwnPasswordInput = {
  body: z.strictObject({
    currentPassword: z.string().optional(),
    newPassword: z.string().optional(),
    confirmPassword: z.string().optional(),
  }),
} satisfies RequestSchemas;

/**
 * The signed-in user as GET /api/auth/me returns it (no password), with the
 * session's current company, role and POS context. Null when signed out.
 * GET /api/bootstrap answers the same shape.
 */
function posAssignments(req: Request, user: NonNullable<Request["user"]>) {
  return {
    assignedLocationId: req.session.currentLocationId ?? user.assignedLocationId ?? null,
    posStation: req.session.currentPOSStation ?? user.posStation ?? null,
    cashAccountId: req.session.cashAccountId ?? user.cashAccountId ?? null,
    canSellNegativeStock: req.session.canSellNegativeStock ?? user.canSellNegativeStock ?? false,
    posViewOnly: Boolean(req.session.posViewOnly ?? false),
  };
}

/**
 * The signed-in user after POST /api/auth/set-company moved the session, as
 * GET /api/auth/me then reports it (the new company's role and flags).
 */
export function switchedUserPayload(req: Request, role: string) {
  req.user = sessionCompanyUser(req, role);
  return authenticatedUserPayload(req);
}

export async function authenticatedUserPayload(req: Request) {
  if (!req.user) return null;
  let username = req.user.username || req.session.username;
  if (!username && req.session.userId) {
    try {
      const dbUser = await storage.getUser(req.session.userId);
      if (dbUser?.username) {
        username = dbUser.username;
        req.session.username = username;
      }
    } catch (error: unknown) {
      logger.warn("[auth/me] Could not hydrate username from DB:", { error: getErrorMessage(error) });
    }
  }
  const { password: _password, ...userWithoutPassword } = req.user;
  return {
    ...userWithoutPassword,
    username,
    currentRole: req.session.currentRole ?? null,
    currentCompanyId: req.session.currentCompanyId ?? null,
    currentLocationId: req.session.currentLocationId ?? null,
    currentPOSStation: req.session.currentPOSStation ?? null,
    ...posAssignments(req, req.user),
    daybookEditDays: req.session.daybookEditDays ?? req.user.daybookEditDays ?? null,
    canAccessCustomers: req.session.canAccessCustomers ?? req.user.canAccessCustomers ?? false,
    canDeleteRecords: req.session.canDeleteRecords ?? false,
  };
}

function registerSelfReadRoutes(app: Express) {
  app.get("/api/auth/me", requireAuth, async (req, res) => {
    const payload = await authenticatedUserPayload(req);
    if (!payload) return res.status(401).json(apiError("AUTH_REQUIRED"));
    res.json(payload);
  });

  registerJnahOwnCorrectionMembershipRoute(app);
}

export function registerCoreAuthSessionRoutes(app: Express) {
  app.post("/api/auth/logout", validateRequest(logoutInput), (req, res) => {
    const sessionId = req.sessionID;
    res.setHeader("Cache-Control", "no-store");
    // Purge this origin’s browser HTTP cache on explicit logout. Media still
    // requires server authorization on reuse even if the browser ignores this.
    res.setHeader("Clear-Site-Data", '"cache"');

    req.session.destroy((error) => {
      if (error) {
        logger.error("[Auth] Session store failed to destroy session during logout", {
          error: getErrorMessage(error),
          sessionId,
        });
        // A failed store delete must still log the browser out. Expire both the
        // in-memory session cookie and the named browser cookie so rolling
        // session middleware cannot re-issue a live cookie on this response.
        if (req.session?.cookie) {
          req.session.cookie.maxAge = 0;
          req.session.cookie.expires = new Date(0);
        }
        res.clearCookie(SESSION_COOKIE_NAME, { path: "/" });
        return res.json({ message: "Logged out successfully", sessionCleanupPending: true });
      }

      // Destroy succeeded: remove the persistent browser cookie as well. This
      // is what makes logout stay logged out after closing and reopening the browser.
      res.clearCookie(SESSION_COOKIE_NAME, { path: "/" });
      res.json({ message: "Logged out successfully" });
    });
  });

  registerSelfReadRoutes(app);

  app.patch(
    "/api/me/password",
    requireLogin,
    validateRequest(changeOwnPasswordInput),
    async (req: Request, res: Response) => {
      try {
        const userId = requireSessionUserId(req);
        const { currentPassword, newPassword, confirmPassword } = req.body;
        if (!currentPassword || !newPassword || !confirmPassword)
          return res.status(400).json({ message: "All password fields are required." });
        if (isPasswordTooShort(newPassword))
          return res.status(400).json({ message: `New password must be at least ${MIN_PASSWORD_LENGTH} characters.` });
        if (newPassword !== confirmPassword)
          return res.status(400).json({ message: "New password and confirmation do not match." });

        const [user] = await db.select().from(users).where(eq(users.id, userId));
        if (!user) return res.status(404).json({ message: "User not found." });
        const { valid } = await verifyPassword(currentPassword, user.password);
        if (!valid) return res.status(400).json({ message: "Current password is incorrect." });

        const credentialVersion = await replacePasswordAndRevokeSessions(userId, await hashPassword(newPassword), {
          exceptSid: req.sessionID,
        });
        advanceCurrentSessionAfterPasswordChange(req.session, credentialVersion);
        await new Promise<void>((resolve, reject) => {
          req.session.save((error: unknown) => (error ? reject(error) : resolve()));
        });

        res.json({ ok: true });
      } catch (error: unknown) {
        logger.error("Error changing password:", { error });
        sendHttpError(res, error);
      }
    }
  );
}
