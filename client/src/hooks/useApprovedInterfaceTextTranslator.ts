import { useCallback, useEffect, useState } from "react";
import type { ApplicationLanguage } from "@shared/applicationLanguageContract";

type TranslateApprovedInterfaceText = (value: string, language: ApplicationLanguage) => string | null;

/**
 * Translates approved interface text (page names, group labels) for search,
 * loading the large interface-translation catalog only for a non-English
 * language. English needs no translation, so English phone users never
 * download the catalog just by opening the "More" sheet. Until the catalog has
 * loaded the function returns null and callers fall back to the English text.
 */
export function useApprovedInterfaceTextTranslator(language: ApplicationLanguage): (value: string) => string | null {
  const [translate, setTranslate] = useState<TranslateApprovedInterfaceText | null>(null);

  useEffect(() => {
    if (language === "en" || translate) return;
    let cancelled = false;
    import("@/components/ApplicationInterfaceTranslator")
      .then((module) => {
        if (!cancelled) setTranslate(() => module.translateApprovedInterfaceText);
      })
      .catch(() => {
        // Search keeps working on the English labels if the catalog cannot load.
      });
    return () => {
      cancelled = true;
    };
  }, [language, translate]);

  return useCallback(
    (value: string) => (language === "en" || !translate ? null : translate(value, language)),
    [language, translate]
  );
}
