function positiveId(query: URLSearchParams, key: string): string | null {
  const values = query.getAll(key);
  if (values.length !== 1 || !/^[1-9]\d*$/.test(values[0])) return null;
  return Number.isSafeInteger(Number(values[0])) ? values[0] : null;
}

/** Carry a validated push intent until the destination shell can consume it. */
export function preservePushNotificationIntent(destination: string, search: string): string {
  const incoming = new URLSearchParams(search);
  const notificationId = positiveId(incoming, "dakzoNotification");
  if (!notificationId) return destination;
  const companyId = positiveId(incoming, "dakzoCompany");
  // Older service workers omit company; a supplied but invalid hint is rejected.
  if (incoming.has("dakzoCompany") && !companyId) return destination;

  const target = new URL(destination, "https://app.invalid");
  target.searchParams.set("dakzoNotification", notificationId);
  if (companyId) target.searchParams.set("dakzoCompany", companyId);
  return target.pathname + target.search + target.hash;
}
