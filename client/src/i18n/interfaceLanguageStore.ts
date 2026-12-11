/**
 * The interface language as a tiny external store, so keyed module catalogs
 * (moduleCatalog.ts) and code outside React can follow it without depending on
 * the provider module. ApplicationLanguageProvider writes it while rendering
 * (children of the same render read the new value) and notifies subscribers in
 * a layout effect (memoized components re-render). Before any provider has
 * rendered it falls back to the browser's saved choice.
 */
import {
  APPLICATION_LANGUAGE_STORAGE_KEY,
  parseApplicationLanguage,
  type ApplicationLanguage,
} from "@shared/applicationLanguageContract";

let current: ApplicationLanguage | null = null;
let notified: ApplicationLanguage | null = null;
const listeners = new Set<() => void>();

function storedLanguage(): ApplicationLanguage {
  if (typeof window === "undefined") return "en";
  try {
    return parseApplicationLanguage(window.localStorage.getItem(APPLICATION_LANGUAGE_STORAGE_KEY));
  } catch {
    return "en";
  }
}

export function getInterfaceLanguage(): ApplicationLanguage {
  return current ?? storedLanguage();
}

/** Record the language during render; call notifyInterfaceLanguage from an effect. */
export function setInterfaceLanguage(language: ApplicationLanguage): void {
  current = language;
}

export function notifyInterfaceLanguage(): void {
  if (notified === current) return;
  notified = current;
  listeners.forEach((listener) => listener());
}

export function subscribeInterfaceLanguage(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Test helper: forget the provider's language. */
export function resetInterfaceLanguage(): void {
  current = null;
  notified = null;
}
