import type { ApplicationLanguage } from "@shared/applicationLanguageContract";
import { translateTrainingGuideText } from "@/i18n/trainingGuideTranslations";
import type { TrainingTopic } from "./trainingCatalog";

/** Translates page and tab names; useApprovedInterfaceTextTranslator loads its dictionary on demand. */
type TranslateName = (name: string) => string | null;

/** Guides are built in English (the recorder reads them so); this is what the reader sees. */
export function localizeTrainingText(
  text: string,
  language: ApplicationLanguage,
  translateName: TranslateName
): string {
  if (language === "en") return text;
  const localizeNames = (names: string) =>
    names
      .split(", ")
      .map((name) => localizeTrainingText(name, language, translateName))
      .join(", ");
  return translateTrainingGuideText(text, language, localizeNames) ?? translateName(text) ?? text;
}

/** The topic in the interface language. `category` stays English: it is the filter value. */
export function localizeTrainingTopic(
  topic: TrainingTopic,
  language: ApplicationLanguage,
  translateName: TranslateName
): TrainingTopic {
  const localize = (text: string) => localizeTrainingText(text, language, translateName);
  return {
    ...topic,
    title: localize(topic.title),
    description: localize(topic.description),
    steps: topic.steps.map(localize),
    tabs: topic.tabs?.map(localize),
  };
}
