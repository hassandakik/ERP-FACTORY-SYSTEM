import { getAppDate } from "../queryClientGetAppDate";
import { type OfflineReadRecipe } from "./offlineBackgroundCatalog";
import { type OfflineReadActor } from "./offlineReadCacheFindColdStartTicket";
export const BACKGROUND_STATUS_EVENT = "erp:offline-background-status";
export const BACKGROUND_REFRESH_EVENT = "erp:offline-background-refresh";
export const BACKGROUND_PREFERENCE_EVENT = "erp:offline-background-preference";

export interface OfflineBackgroundStatus {
  companyId: number;
  userId: string;
  state: "waiting" | "paused" | "refreshing" | "ready" | "partial";
  completed: number;
  total: number;
  lastUpdatedAt: number | null;
  detail: string;
}
let status: OfflineBackgroundStatus | null = null;
export function getOfflineBackgroundStatus(): OfflineBackgroundStatus | null {
  return status;
}

export function publish(value: OfflineBackgroundStatus | null) {
  status = value;
  window.dispatchEvent(new Event(BACKGROUND_STATUS_EVENT));
}

export function preferenceKey(actor: OfflineReadActor) {
  return "erp:offline-auto:" + JSON.stringify([actor.companyId, actor.userId]);
}
export function isOfflineAutoPreparationEnabled(actor: OfflineReadActor): boolean {
  try {
    return localStorage.getItem(preferenceKey(actor)) !== "off";
  } catch {
    return false;
  }
}
export function setOfflineAutoPreparationEnabled(actor: OfflineReadActor, enabled: boolean): void {
  try {
    localStorage.setItem(preferenceKey(actor), enabled ? "on" : "off");
  } catch {
    return;
  }
  window.dispatchEvent(new Event(BACKGROUND_PREFERENCE_EVENT));
}

export function seedRecipe(page: string, url: string): OfflineReadRecipe {
  // The normal ERP/POS readers use the exact no-variant representation.
  // Adding x-client-date here produced encrypted rows that those readers must
  // (correctly) reject as a different representation. Factory requests have
  // an explicit page contract and retain their business-date header.
  const headers: [string, string][] = [];
  if (page.startsWith("/factory/"))
    headers.push(["x-client-date", getAppDate()], ["x-app-mode", "factory"], ["x-factory-page", page]);
  return { page, url, headers };
}
