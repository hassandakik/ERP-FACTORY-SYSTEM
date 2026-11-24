import { dispatchNotification, type NotificationEventType } from "./notificationService";
import { logger } from "./logger";

/**
 * Factory domain alerts are informational, never part of Factory posting.
 * Call only after an actual database transaction or audited workflow succeeds.
 */
export function notifyFactoryCommitted(input: {
  eventType: NotificationEventType;
  companyId: number | null | undefined;
  entityType: string;
  entityId: number | null | undefined;
  userId?: string | null;
  reference: string;
  title: string;
  /** The exact posting revision when events can recur on one entity. */
  revision?: number;
  /** Edits without a stable revision use the existing five-minute guard. */
  isUpdate?: boolean;
}): void {
  const { companyId, entityId } = input;
  if (
    !Number.isSafeInteger(companyId) ||
    !companyId ||
    companyId <= 0 ||
    !Number.isSafeInteger(entityId) ||
    !entityId ||
    entityId <= 0
  )
    return;
  const revision = input.revision;
  if (revision !== undefined && (!Number.isSafeInteger(revision) || revision < 0)) return;
  const message = input.reference.trim().slice(0, 100);
  void dispatchNotification({
    eventType: input.eventType,
    companyId,
    entityType: input.entityType,
    entityId,
    triggeredByUserId: input.userId ?? null,
    title: input.title,
    message: message ? `${input.title}: ${message}` : input.title,
    idempotencyKey: input.isUpdate
      ? undefined
      : `${input.entityType}:${entityId}${revision === undefined ? "" : `:${revision}`}`,
  }).catch((error: unknown) => {
    logger.error("[Factory Notifications] dispatch failed", {
      eventType: input.eventType,
      companyId,
      entityId,
      error: String(error),
    });
  });
}
