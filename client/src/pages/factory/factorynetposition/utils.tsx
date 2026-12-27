/** Date helpers of the Factory net position pages. */
import { toIsoLocalDate, formatDate } from "@/lib/format/dates";

export function todayStr() {
  return toIsoLocalDate(new Date());
}

export function formatDateLabel(date: string): string {
  return formatDate(date);
}
