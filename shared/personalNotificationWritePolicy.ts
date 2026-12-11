/** These actions affect only the authenticated user's inbox and push delivery. */
const PERSONAL_NOTIFICATION_WRITES = new Set([
  "POST /api/notifications/read-all",
  "POST /api/notifications/push/subscribe",
  "POST /api/notifications/push/unsubscribe",
  "POST /api/notifications/push/disable-all",
  "PUT /api/notifications/push/preferences",
]);

export function isPersonalNotificationWrite(method: string, path: string): boolean {
  const verb = method.toUpperCase();
  return (
    PERSONAL_NOTIFICATION_WRITES.has(`${verb} ${path}`) ||
    (verb === "POST" && /^\/api\/notifications\/[1-9]\d*\/read$/.test(path))
  );
}
