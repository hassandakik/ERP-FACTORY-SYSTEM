import { dispatchNotification, type NotificationEventType } from "./notificationService";
import { logger } from "./logger";

/**
 * Phase 3: user-configured, post-commit ERP notifications.
 * This is informational only: a notification failure never changes a voucher,
 * purchase order, inventory movement, stock count, or HTTP success response.
 */
export function notifyErpCommitted(
  eventType: NotificationEventType,
  companyId: number | null | undefined,
  entityType: string,
  entityId: number | null | undefined,
  actorUserId: string | null | undefined,
  reference: string,
  title: string
): void {
  if (
    !Number.isSafeInteger(companyId) ||
    !companyId ||
    companyId <= 0 ||
    !Number.isSafeInteger(entityId) ||
    !entityId ||
    entityId <= 0
  )
    return;
  const normalizedReference = reference.slice(0, 100).trim();
  void dispatchNotification({
    eventType,
    companyId,
    entityType,
    entityId,
    triggeredByUserId: actorUserId ?? null,
    // Create/posted events are idempotent across repeated request delivery.
    // Update events intentionally use the 5-minute repeated-entity protection.
    idempotencyKey: eventType.endsWith("_UPDATED") ? undefined : `${entityType}:${entityId}`,
    title,
    message: normalizedReference ? `${title}: ${normalizedReference}` : title,
  }).catch((error: unknown) => {
    logger.error("[ERP Notification] unexpected dispatch error", {
      eventType,
      companyId,
      entityId,
      error: String(error),
    });
  });
}
