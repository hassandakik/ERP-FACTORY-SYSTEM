import { db } from "../db";
import { getErrorMessage } from "../lib/httpHandlers";
import { logger } from "./logger";
import {
  notifications,
  notificationRules,
  notificationPushDeliveries,
  notificationPushSubscriptions,
  users,
  userCompanyRoles,
} from "@shared/schema";
import { eq, and, gte, inArray, sql } from "drizzle-orm";
import { processPendingWebPush } from "../services/notificationPushDelivery";
import { isWebPushConfigured } from "../services/webPushTransport";

export const NOTIFICATION_EVENT_TYPES = {
  LOADING_STARTED: "LOADING_STARTED",
  FACTORY_IGNORE_PROFORMA_APPROVAL: "FACTORY_IGNORE_PROFORMA_APPROVAL",
  LOADING_FINALIZED: "LOADING_FINALIZED",
  INVOICE_PENDING: "INVOICE_PENDING",
  INVOICE_FINALIZED: "INVOICE_FINALIZED",
  INTERCOMPANY_REQUEST: "INTERCOMPANY_REQUEST",
  FACTORY_CONTAINER_OFFLOADED: "FACTORY_CONTAINER_OFFLOADED",
  FACTORY_PAYROLL_GENERATED: "FACTORY_PAYROLL_GENERATED",
  FACTORY_BALES_FINALIZED: "FACTORY_BALES_FINALIZED",
  FACTORY_MIX_BATCH_CREATED: "FACTORY_MIX_BATCH_CREATED",
  FACTORY_MIX_BATCH_COMPLETED: "FACTORY_MIX_BATCH_COMPLETED",
  FACTORY_DISPATCH_TRIP_CREATED: "FACTORY_DISPATCH_TRIP_CREATED",
  FACTORY_DISPATCH_TRIP_CLOSED: "FACTORY_DISPATCH_TRIP_CLOSED",
  FACTORY_DISPATCH_TRIP_REOPENED: "FACTORY_DISPATCH_TRIP_REOPENED",
  FACTORY_DISPATCH_TRIP_POSTED: "FACTORY_DISPATCH_TRIP_POSTED",
  FACTORY_DISPATCH_TRIP_REVERSED: "FACTORY_DISPATCH_TRIP_REVERSED",
  FACTORY_ATTENDANCE_UPDATED: "FACTORY_ATTENDANCE_UPDATED",
  ERP_VOUCHER_CREATED: "ERP_VOUCHER_CREATED",
  ERP_VOUCHER_POSTED: "ERP_VOUCHER_POSTED",
  ERP_VOUCHER_UPDATED: "ERP_VOUCHER_UPDATED",
  ERP_VOUCHER_DELETED: "ERP_VOUCHER_DELETED",
  ERP_PAYMENT_POSTED: "ERP_PAYMENT_POSTED",
  ERP_RECEIPT_POSTED: "ERP_RECEIPT_POSTED",
  ERP_INVOICE_OVERDUE: "ERP_INVOICE_OVERDUE",
  ERP_RECONCILIATION_ISSUE: "ERP_RECONCILIATION_ISSUE",
  ERP_FX_REVALUATION_POSTED: "ERP_FX_REVALUATION_POSTED",
  ERP_INTERCOMPANY_PAYMENT_POSTED: "ERP_INTERCOMPANY_PAYMENT_POSTED",
  ERP_CREDIT_NOTE_CREATED: "ERP_CREDIT_NOTE_CREATED",
  ERP_CREDIT_NOTE_UPDATED: "ERP_CREDIT_NOTE_UPDATED",
  ERP_STOCK_ADJUSTMENT_CREATED: "ERP_STOCK_ADJUSTMENT_CREATED",
  ERP_STOCK_ADJUSTMENT_UPDATED: "ERP_STOCK_ADJUSTMENT_UPDATED",
  ERP_PURCHASE_ORDER_IMPORTED: "ERP_PURCHASE_ORDER_IMPORTED",
  ERP_PURCHASE_ORDER_UPDATED: "ERP_PURCHASE_ORDER_UPDATED",
  ERP_PURCHASE_ORDER_DELETED: "ERP_PURCHASE_ORDER_DELETED",
  SECURITY_ACCOUNT_ALERT: "SECURITY_ACCOUNT_ALERT",
} as const;

export type NotificationEventType = (typeof NOTIFICATION_EVENT_TYPES)[keyof typeof NOTIFICATION_EVENT_TYPES];

interface DispatchOptions {
  eventType: NotificationEventType;
  title: string;
  message: string;
  entityType?: string;
  entityId?: number;
  triggeredByUserId?: string | null;
  companyId: number;
  /** Stable identity for retries of one committed business event. */
  idempotencyKey?: string;
  /**
   * Users who receive this event without a notification rule (the account an
   * account-security alert is about). They must still be active and assigned
   * to the company.
   */
  alsoNotifyUserIds?: readonly string[];
}

export async function dispatchNotification(opts: DispatchOptions): Promise<void> {
  try {
    const rules = await db
      .select({ recipientUserId: notificationRules.recipientUserId })
      .from(notificationRules)
      .where(
        and(
          eq(notificationRules.eventType, opts.eventType),
          eq(notificationRules.companyId, opts.companyId),
          eq(notificationRules.isEnabled, true)
        )
      );

    if (!Number.isSafeInteger(opts.companyId) || opts.companyId <= 0) {
      logger.error("[NotificationService] Refusing notification without valid company scope");
      return;
    }
    const recipientIds = recipientsOf(rules, opts);
    if (recipientIds.length === 0) return;
    const stableKey = opts.idempotencyKey ? `${opts.eventType}:${opts.idempotencyKey}` : null;

    // Only deliver to users that exist AND have active=true
    const activeUsers = await db
      .select({ id: users.id })
      .from(users)
      .where(and(inArray(users.id, recipientIds), eq(users.active, true)));

    // An enabled global event rule alone does not grant access to company data.
    // Resolve current assignments at delivery time so revoked users stop receiving alerts.
    const companyAssignments = await db
      .select({ userId: userCompanyRoles.userId })
      .from(userCompanyRoles)
      .where(and(eq(userCompanyRoles.companyId, opts.companyId), inArray(userCompanyRoles.userId, recipientIds)));
    const authorizedSet = new Set(companyAssignments.map((assignment) => assignment.userId));
    const activeSet = new Set(activeUsers.map((u) => u.id));
    const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);

    for (const recipientUserId of recipientIds) {
      if (!activeSet.has(recipientUserId) || !authorizedSet.has(recipientUserId)) continue;

      // Advisory transaction lock serializes concurrent deliveries for one
      // recipient + event + entity; the unique key also protects explicit retries.
      const insertedId = await db.transaction(async (tx): Promise<number | null> => {
        const identity = notificationIdentity(opts, recipientUserId, stableKey);
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${identity}, 0))`);
        if (stableKey) {
          const delivered = await tx
            .select({ id: notifications.id })
            .from(notifications)
            .where(
              and(
                eq(notifications.companyId, opts.companyId),
                eq(notifications.recipientUserId, recipientUserId),
                eq(notifications.idempotencyKey, stableKey)
              )
            )
            .limit(1);
          if (delivered.length) return null;
        } else if (opts.entityType && opts.entityId != null) {
          const recent = await tx
            .select({ id: notifications.id })
            .from(notifications)
            .where(
              and(
                eq(notifications.companyId, opts.companyId),
                eq(notifications.recipientUserId, recipientUserId),
                eq(notifications.eventType, opts.eventType),
                eq(notifications.entityType, opts.entityType),
                eq(notifications.entityId, opts.entityId),
                gte(notifications.createdAt, fiveMinutesAgo)
              )
            )
            .limit(1);
          if (recent.length) return null;
        }
        const [inserted] = await tx
          .insert(notifications)
          .values(buildDeliveryRecord(recipientUserId, opts, stableKey))
          .onConflictDoNothing()
          .returning({ id: notifications.id });
        // Transactional outbox: a committed inbox row can never lose its
        // initial delivery jobs because the server crashes before enqueue.
        if (inserted && isWebPushConfigured()) {
          const devices = await tx
            .select({ id: notificationPushSubscriptions.id })
            .from(notificationPushSubscriptions)
            .where(
              and(
                eq(notificationPushSubscriptions.userId, recipientUserId),
                sql`${notificationPushSubscriptions.disabledAt} IS NULL`
              )
            );
          if (devices.length) {
            await tx
              .insert(notificationPushDeliveries)
              .values(
                devices.map((device) => ({
                  notificationId: inserted.id,
                  subscriptionId: device.id,
                }))
              )
              .onConflictDoNothing();
          }
        }
        return inserted?.id ?? null;
      });
      if (insertedId != null && isWebPushConfigured()) {
        void processPendingWebPush().catch((error: unknown) =>
          logger.error("[NotificationService] Web Push wake failed", { error: getErrorMessage(error) })
        );
      }
    }
  } catch (err: unknown) {
    logger.error("[NotificationService] Failed to dispatch notification:", { error: getErrorMessage(err) });
  }
}

function recipientsOf(rules: readonly { recipientUserId: string }[], opts: DispatchOptions): string[] {
  return [...new Set([...rules.map((r) => r.recipientUserId), ...(opts.alsoNotifyUserIds ?? [])])];
}

function notificationIdentity(opts: DispatchOptions, recipientUserId: string, stableKey: string | null) {
  return [
    opts.companyId,
    recipientUserId,
    opts.eventType,
    opts.entityType ?? "",
    opts.entityId ?? "",
    stableKey ?? "",
  ].join(":");
}

function buildDeliveryRecord(recipientUserId: string, opts: DispatchOptions, stableKey: string | null) {
  return {
    recipientUserId,
    eventType: opts.eventType,
    idempotencyKey: stableKey,
    title: opts.title,
    message: opts.message,
    entityType: opts.entityType ?? null,
    entityId: opts.entityId ?? null,
    triggeredByUserId: opts.triggeredByUserId ?? null,
    companyId: opts.companyId,
    isRead: false,
  };
}
