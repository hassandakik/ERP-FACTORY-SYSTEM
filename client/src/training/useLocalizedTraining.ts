import { useMemo } from "react";
import type { ApplicationLanguage } from "@shared/applicationLanguageContract";
import { useApprovedInterfaceTextTranslator } from "@/hooks/useApprovedInterfaceTextTranslator";
import { localizeTrainingText, localizeTrainingTopic } from "./localizeTrainingTopic";
import type { TrainingTopic } from "./trainingCatalog";

/** The guides in the reader's language, and a function for the category names around them. */
export function useLocalizedTraining(topics: readonly TrainingTopic[], language: ApplicationLanguage) {
  const translateName = useApprovedInterfaceTextTranslator(language);
  const visible = useMemo(
    () => topics.map((topic) => localizeTrainingTopic(topic, language, translateName)),
    [topics, language, translateName]
  );
  return { visible, localize: (text: string) => localizeTrainingText(text, language, translateName) };
}
