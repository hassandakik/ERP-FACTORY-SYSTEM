import { dashboardText } from "@/i18n/catalog/dashboard";
/**
 * Pure helpers and lookup tables for the Dashboard page.
 *
 * Extracted from Dashboard.tsx during the Phase 4 god-file split.
 */

export function getGreeting(now = new Date()) {
  const h = now.getHours();
  if (h < 12) return dashboardText("dashboard.goodMorning");
  if (h < 17) return dashboardText("dashboard.goodAfternoon");
  return dashboardText("dashboard.goodEvening");
}
