import type { ApplicationLanguage } from "@shared/applicationLanguageContract";
import { mainCatchUpTranslationsPart1 } from "./mainCatchUpTranslations.part1";
import { mainCatchUpTranslationsPart2 } from "./mainCatchUpTranslations.part2";
import { mainCatchUpTranslationsPart3 } from "./mainCatchUpTranslations.part3";
import { mainCatchUpTranslationsPart4 } from "./mainCatchUpTranslations.part4";
import { mainCatchUpTranslationsPart5 } from "./mainCatchUpTranslations.part5";
import { mainCatchUpTranslationsPart6 } from "./mainCatchUpTranslations.part6";
import { createPhase3TemplateTranslator } from "./phase3TemplateTranslationRuntime";
import type { Phase3SharedUiEntry } from "./sharedUiPhase3TranslationTypes";

/**
 * Interface text that reached main between the 2026-11-24 i18n re-baseline and
 * 2026-12-02 without Arabic or French (parts 5 and 6: text added on 2026-12-01 and
 * 2026-12-02 after the first catch-up merged). Brings the untranslated-text ratchets
 * (audit-i18n-phase14, verify-phase9-final-i18n-baseline) back under their
 * reviewed ceilings by translating the text rather than raising the ceilings.
 */
export const mainCatchUpTranslations: readonly Phase3SharedUiEntry[] = [
  ...mainCatchUpTranslationsPart1,
  ...mainCatchUpTranslationsPart2,
  ...mainCatchUpTranslationsPart3,
  ...mainCatchUpTranslationsPart4,
  ...mainCatchUpTranslationsPart5,
  ...mainCatchUpTranslationsPart6,
];

const exactTranslations = new Map<string, Phase3SharedUiEntry>();
for (const entry of mainCatchUpTranslations) {
  if (!entry.en.includes("${")) exactTranslations.set(entry.en, entry);
}
const templateTranslator = createPhase3TemplateTranslator(mainCatchUpTranslations);

export function isMainCatchUpText(value: string): boolean {
  const normalized = value.trim();
  return exactTranslations.has(normalized) || templateTranslator.matches(normalized);
}

export function translateMainCatchUpText(value: string, language: ApplicationLanguage): string | null {
  const leading = value.match(/^\s*/)?.[0] ?? "";
  const trailing = value.match(/\s*$/)?.[0] ?? "";
  const normalized = value.trim();
  const exact = exactTranslations.get(normalized);
  if (exact) return `${leading}${exact[language]}${trailing}`;
  return templateTranslator.translate(value, language, (capture) => capture);
}
