/**
 * Keyed interface text for the status-codes module (stored statuses, events and types; read them through codeLabel).
 */
import type { MessageParams } from "@shared/i18n/messageFormat";
import { getInterfaceLanguage } from "@/i18n/interfaceLanguageStore";
import { defineModuleCatalog, translateModuleText, type ModuleMessageKey } from "@/i18n/moduleCatalog";
import english from "./status-codes.en.json";

export const statusCodesCatalog = defineModuleCatalog("status-codes", english, {
  ar: () => import("./status-codes.ar.json"),
  fr: () => import("./status-codes.fr.json"),
});

export type StatusCodesMessageKey = ModuleMessageKey<Extract<keyof typeof english, string>>;

/** For code outside components (event handlers, toasts): uses the interface language at call time. */
export function statusCodesText(key: StatusCodesMessageKey, params?: MessageParams): string {
  return translateModuleText(statusCodesCatalog, key, getInterfaceLanguage(), params);
}
