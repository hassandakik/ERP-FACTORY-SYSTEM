// Extracted from ./productionTargetBonusCoreRoutes.ts
import type { Request } from "express";
import { parseDate, todayBeirut } from "../../../services/factory/staff-tracking/productionTargetBonusCoreHelpers";

export function rangeFrom(query: Request["query"]) {
  const startDate = parseDate(query.startDate);
  const endDate = parseDate(query.endDate);
  if (!startDate || !endDate || startDate > endDate || endDate > todayBeirut()) return null;
  const days: string[] = [];
  for (let day = startDate; day <= endDate;) {
    if (days.length >= 84) return null;
    days.push(day);
    const next = new Date(day + "T12:00:00Z");
    next.setUTCDate(next.getUTCDate() + 1);
    day = next.toISOString().slice(0, 10);
  }
  return { startDate, endDate, days };
}
