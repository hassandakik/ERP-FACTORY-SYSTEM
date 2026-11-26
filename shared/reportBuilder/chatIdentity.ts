/** Exact GREEN API recipient identities. A legacy group contains one hyphen;
 * newer groups are numeric-only. Never normalize an approved destination.
 * Contract: https://green-api.com/en/docs/api/chat-id/
 */
const individual = /^[0-9]{5,25}@c[.]us$/;
const group = /^[0-9]{5,25}(?:-[0-9]{5,25})?@g[.]us$/;

export function isReportChatId(value: unknown): value is string {
  return typeof value === "string" && value.length <= 56 && (individual.test(value) || group.test(value));
}
