/** Date helpers of the Factory net position pages. */
import { toIsoLocalDate } from "@/lib/format/dates";

export function todayStr() {
  return toIsoLocalDate(new Date());
}

export function formatDateLabel(date: string): string {
  const d = new Date(date + "T12:00:00Z");
  return d.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
}
