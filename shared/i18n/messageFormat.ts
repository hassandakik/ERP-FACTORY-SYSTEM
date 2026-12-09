/**
 * The one message formatter shared by the client `t()` and the server's
 * localized messages (WhatsApp, e-mail, documents, API errors).
 *
 * - Interpolation: `{name}` is replaced by `params.name`. Numbers are written
 *   with the language's separators and Latin digits (the app-wide digit policy,
 *   see client/src/lib/format/formatSettings.ts). Unknown placeholders are left
 *   as they are so a missing parameter is visible instead of silently empty.
 * - Plurals: when `params.count` is a number the lookup first tries
 *   `key_<category>` where category comes from `Intl.PluralRules` for the
 *   language (Arabic uses all six: zero, one, two, few, many, other), then
 *   `key_other`, then `key` itself.
 */
import type { ApplicationLanguage } from "../applicationLanguageContract";

export type MessageParamValue = string | number | null | undefined;
export type MessageParams = Readonly<Record<string, MessageParamValue>>;
export type PluralCategory = Intl.LDMLPluralRule;

export const PLURAL_CATEGORIES: readonly PluralCategory[] = ["zero", "one", "two", "few", "many", "other"];

const MESSAGE_LOCALES: Record<ApplicationLanguage, string> = {
  en: "en-US",
  fr: "fr-FR",
  ar: "ar-u-nu-latn",
};

const pluralRulesCache = new Map<ApplicationLanguage, Intl.PluralRules>();
const numberFormatCache = new Map<ApplicationLanguage, Intl.NumberFormat>();

export function messageLocale(language: ApplicationLanguage): string {
  return MESSAGE_LOCALES[language] ?? MESSAGE_LOCALES.en;
}

export function selectPluralCategory(count: number, language: ApplicationLanguage): PluralCategory {
  let rules = pluralRulesCache.get(language);
  if (!rules) {
    rules = new Intl.PluralRules(messageLocale(language));
    pluralRulesCache.set(language, rules);
  }
  return rules.select(count);
}

function formatParam(value: MessageParamValue, language: ApplicationLanguage): string {
  if (value == null) return "";
  if (typeof value === "number") {
    let format = numberFormatCache.get(language);
    if (!format) {
      format = new Intl.NumberFormat(messageLocale(language), { maximumFractionDigits: 20, useGrouping: true });
      numberFormatCache.set(language, format);
    }
    return Number.isFinite(value) ? format.format(value) : String(value);
  }
  return value;
}

const PLACEHOLDER = /\{([A-Za-z_][A-Za-z0-9_]*)\}/g;

export function interpolateMessage(
  template: string,
  params: MessageParams | undefined,
  language: ApplicationLanguage
): string {
  if (!params || !template.includes("{")) return template;
  return template.replace(PLACEHOLDER, (match, name: string) =>
    Object.prototype.hasOwnProperty.call(params, name) ? formatParam(params[name], language) : match
  );
}

/** The keys a plural lookup tries, in order. */
export function pluralLookupKeys(key: string, count: number, language: ApplicationLanguage): string[] {
  const category = selectPluralCategory(count, language);
  const keys = [`${key}_${category}`];
  if (category !== "other") keys.push(`${key}_other`);
  keys.push(key);
  return keys;
}

/**
 * Resolve `key` through `lookup` (which returns the template for one key in one
 * language, or undefined) and format it. Falls back to English, then to the key.
 */
export function formatMessage(
  lookup: (key: string, language: ApplicationLanguage) => string | undefined,
  key: string,
  language: ApplicationLanguage,
  params?: MessageParams
): string {
  const count = params?.count;
  const candidates = typeof count === "number" ? null : [key];
  const languages: ApplicationLanguage[] = language === "en" ? ["en"] : [language, "en"];
  for (const lang of languages) {
    const keys = candidates ?? pluralLookupKeys(key, count as number, lang);
    for (const candidate of keys) {
      const template = lookup(candidate, lang);
      if (template != null) return interpolateMessage(template, params, language);
    }
  }
  return key;
}

/** `foo.items` when the catalog holds `foo.items_one` / `foo.items_other`. */
export type PluralBaseKey<K extends string> = K extends `${infer Base}_${PluralCategory}` ? Base : never;
