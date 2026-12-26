import type { ApplicationLanguage } from "@shared/applicationLanguageContract";
import guideText from "./data/trainingGuideTranslations.json";
import { createPhase3TemplateTranslator } from "./phase3TemplateTranslationRuntime";

const translations = new Map(guideText.map((entry) => [entry.en, entry]));
const templates = createPhase3TemplateTranslator(guideText, { onlyOwnText: true });

/**
 * A Help & Training guide sentence in the interface language; null when it has no translation.
 * `translateName` translates the page and tab names inside a sentence.
 */
export function translateTrainingGuideText(
  text: string,
  language: ApplicationLanguage,
  translateName: (name: string) => string
): string | null {
  return translations.get(text)?.[language] ?? templates.translate(text, language, translateName);
}
