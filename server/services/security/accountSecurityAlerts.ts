/**
 * Account-security alerts. Each event is written to the security audit trail
 * (audit_log, "SECURITY:" actions, read by the security anomaly report) for
 * every company the account belongs to, and raised as a notification to the
 * account's own user plus anyone an admin chose for "Account security alert"
 * in Notification Settings.
 *
 * Alerts never block or slow the request that raised them: they run after it
 * and only log their own failures. Sign-in requests in particular must not
 * take longer for real usernames than for unknown ones.
 */
import type { Request } from "express";
import { eq } from "drizzle-orm";
import { userCompanyRoles, users } from "@shared/schema";
import { db } from "../../db";
import { logger } from "../../lib/logger";
import { getErrorMessage } from "../../lib/httpHandlers";
import { NOTIFICATION_EVENT_TYPES, dispatchNotification } from "../../lib/notificationService";
import { clientAddress } from "../../security/clientAddress";
import { getAuditActorContext, isSystemAuditActor } from "../audit/auditActorContext";
import type { SecurityEventKind, SecurityOutcome } from "./securityAuditPolicy";
import { persistSecurityEvent } from "./securityAuditRuntime";

interface AccountSecurityEventSpec {
  kind: SecurityEventKind;
  outcome: SecurityOutcome;
  title: string;
  message: (username: string) => string;
}

export const ACCOUNT_SECURITY_EVENTS = {
  ACCOUNT_LOCKED: {
    kind: "authentication",
    outcome: "denied",
    title: "Account locked",
    message: (username) => `Too many wrong passwords were entered for ${username}. Sign-in is blocked for 15 minutes.`,
  },
  TWO_FACTOR_LOCKED: {
    kind: "authentication",
    outcome: "denied",
    title: "Wrong sign-in codes",
    message: (username) =>
      `The correct password for ${username} was entered, followed by too many wrong authenticator codes. Sign-in is blocked for 15 minutes. If this was not you, change the password.`,
  },
  RECOVERY_CODE_USED: {
    kind: "authentication",
    outcome: "allowed",
    title: "Recovery code used",
    message: (username) => `${username} signed in with a recovery code instead of the authenticator app.`,
  },
  AUTHENTICATOR_ENROLLED: {
    kind: "authentication",
    outcome: "allowed",
    title: "Authenticator app set up",
    message: (username) => `An authenticator app was set up for two-step sign-in on ${username}.`,
  },
  AUTHENTICATOR_REMOVED: {
    kind: "authentication",
    outcome: "allowed",
    title: "Authenticator app removed",
    message: (username) =>
      `The authenticator app for two-step sign-in was removed from ${username}. If this was not you, change the password.`,
  },
  AUTHENTICATOR_RESET_BY_ADMIN: {
    kind: "privileged-operation",
    outcome: "allowed",
    title: "Two-step sign-in reset by an admin",
    message: (username) =>
      `An admin removed the authenticator app from ${username}. A new one is set up at the next sign-in that needs it.`,
  },
  RECOVERY_CODES_REPLACED: {
    kind: "authentication",
    outcome: "allowed",
    title: "Recovery codes replaced",
    message: (username) => `New recovery codes were made for ${username}. The old ones no longer work.`,
  },
  PASSKEY_ADDED: {
    kind: "authentication",
    outcome: "allowed",
    title: "Passkey added",
    message: (username) => `A new passkey was added to ${username}.`,
  },
  PASSKEY_REMOVED: {
    kind: "authentication",
    outcome: "allowed",
    title: "Passkey removed",
    message: (username) => `A passkey was removed from ${username}.`,
  },
  PASSWORD_CHANGED: {
    kind: "session",
    outcome: "allowed",
    title: "Password changed",
    message: (username) => `The password for ${username} was changed. Other devices were signed out.`,
  },
  PASSWORD_RESET_BY_ADMIN: {
    kind: "privileged-operation",
    outcome: "allowed",
    title: "Password reset by an admin",
    message: (username) => `An admin reset the password for ${username}. All of its devices were signed out.`,
  },
  MASTER_PASSWORD_SIGN_IN: {
    kind: "privileged-operation",
    outcome: "allowed",
    title: "Emergency password used",
    message: (username) => `Someone signed in as ${username} with the emergency master password.`,
  },
} as const satisfies Record<string, AccountSecurityEventSpec>;

export type AccountSecurityEvent = keyof typeof ACCOUNT_SECURITY_EVENTS;

export interface AccountSecurityAlert {
  event: AccountSecurityEvent;
  /** The account the event is about. */
  userId: string;
  /** Looked up from the user when not given. */
  username?: string;
  /** Who caused it, when that is a different signed-in user (an admin reset). */
  actorUserId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}

async function companiesOf(userId: string): Promise<number[]> {
  const rows = await db
    .select({ companyId: userCompanyRoles.companyId })
    .from(userCompanyRoles)
    .where(eq(userCompanyRoles.userId, userId));
  return [...new Set(rows.map((row) => row.companyId))].filter((id) => Number.isSafeInteger(id) && id > 0);
}

async function usernameOf(userId: string): Promise<string> {
  const [row] = await db.select({ username: users.username }).from(users).where(eq(users.id, userId)).limit(1);
  return row?.username ?? userId;
}

/** Writes the audit records and notifications for one event. Resolves after both. */
export async function deliverAccountSecurityAlert(alert: AccountSecurityAlert): Promise<void> {
  const spec: AccountSecurityEventSpec = ACCOUNT_SECURITY_EVENTS[alert.event];
  const occurredAt = Date.now();
  const username = alert.username ?? (await usernameOf(alert.userId));
  const companies = await companiesOf(alert.userId);
  const base = {
    kind: spec.kind,
    action: alert.event,
    outcome: spec.outcome,
    actorUserId: alert.actorUserId ?? alert.userId,
    targetType: "user",
    targetId: alert.userId,
    ipAddress: alert.ipAddress ?? null,
    userAgent: alert.userAgent ?? null,
    occurredAt,
  } as const;
  // Each record commits on its own, so a failed write cannot undo anything else.
  const persist = (companyId: number | null) =>
    db.transaction((tx) => persistSecurityEvent(tx, { ...base, companyId }, username));
  if (companies.length === 0) {
    await persist(null);
    return;
  }
  for (const companyId of companies) {
    await persist(companyId);
    await dispatchNotification({
      eventType: NOTIFICATION_EVENT_TYPES.SECURITY_ACCOUNT_ALERT,
      title: spec.title,
      message: spec.message(username),
      triggeredByUserId: alert.actorUserId ?? null,
      companyId,
      idempotencyKey: `${alert.event}:${alert.userId}:${occurredAt}`,
      alsoNotifyUserIds: [alert.userId],
    });
  }
}

const inFlight = new Set<Promise<void>>();

/**
 * Raises an alert after the current request, without waiting for it or failing
 * it. The request's address and browser are read now, while it is current.
 */
export function raiseAccountSecurityAlert(req: Request | null, alert: Omit<AccountSecurityAlert, "userAgent">): void {
  const ipAddress = req ? clientAddress(req) : (alert.ipAddress ?? null);
  const userAgent = req?.get("user-agent") ?? null;
  const delivery = new Promise<void>((resolve) => setImmediate(resolve))
    .then(() => deliverAccountSecurityAlert({ ...alert, ipAddress, userAgent }))
    .catch((error: unknown) =>
      logger.error("[Security] Account security alert failed:", {
        event: alert.event,
        userId: alert.userId,
        error: getErrorMessage(error),
      })
    )
    .finally(() => inFlight.delete(delivery));
  inFlight.add(delivery);
}

/**
 * Raised by every password replacement (userPasswordChangeService). The
 * request's audit actor tells a user's own change from an admin's reset.
 */
export function raisePasswordReplacedAlert(userId: string): void {
  const actor = getAuditActorContext();
  const actorUserId = actor?.actorId && !isSystemAuditActor(actor.actorId) ? actor.actorId : null;
  raiseAccountSecurityAlert(null, {
    event: actorUserId === userId ? "PASSWORD_CHANGED" : "PASSWORD_RESET_BY_ADMIN",
    userId,
    actorUserId: actorUserId === userId ? null : actorUserId,
    ipAddress: actor?.ip ?? null,
  });
}

/** Resolves once every alert raised so far has been written (or has failed and been logged). */
export async function settleAccountSecurityAlerts(): Promise<void> {
  while (inFlight.size) await Promise.all([...inFlight]);
}
