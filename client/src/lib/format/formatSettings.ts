import type { ApplicationLanguage } from "@shared/applicationLanguageContract";

/** The per-user date preference (shared/schema/users.ts). */
export type DateFormatPreference = "MM/DD/YYYY" | "DD/MM/YYYY";

export interface FormatSettings {
  language: ApplicationLanguage;
  dateFormat: DateFormatPreference;
}

/** Explicit settings for one call; anything left out comes from the signed-in user's settings. */
export type FormatSettingsOverride = Partial<FormatSettings>;

const DEFAULT_SETTINGS: FormatSettings = { language: "en", dateFormat: "MM/DD/YYYY" };
let currentSettings: FormatSettings = DEFAULT_SETTINGS;

/**
 * Number locale per application language. Digits stay Latin in every language
 * (an explicit policy: amounts must read the same on every device and match
 * printed vouchers), while separators follow the language: 1,234.5 in English,
 * 1 234,5 in French.
 */
const NUMBER_LOCALES: Record<ApplicationLanguage, string> = {
  en: "en-US",
  fr: "fr-FR",
  ar: "ar-u-nu-latn",
};

export function numberLocale(language: ApplicationLanguage): string {
  return NUMBER_LOCALES[language] ?? NUMBER_LOCALES.en;
}

/**
 * Called by the language and date-format providers so formatters used outside
 * React (table column definitions, export builders) follow the same settings.
 */
export function setFormatSettings(next: FormatSettingsOverride): void {
  const merged = { ...currentSettings, ...next };
  if (merged.language !== currentSettings.language || merged.dateFormat !== currentSettings.dateFormat) {
    currentSettings = merged;
  }
}

/** Locale of the interface language for `toLocaleDateString`, so month and day names are translated. */
export function interfaceLocale(): string {
  return numberLocale(currentSettings.language);
}

export function getFormatSettings(): FormatSettings {
  return currentSettings;
}

export function resolveFormatSettings(override?: FormatSettingsOverride): FormatSettings {
  return override ? { ...currentSettings, ...override } : currentSettings;
}

/** Test helper: back to English and MM/DD/YYYY. */
export function resetFormatSettings(): void {
  currentSettings = DEFAULT_SETTINGS;
}
