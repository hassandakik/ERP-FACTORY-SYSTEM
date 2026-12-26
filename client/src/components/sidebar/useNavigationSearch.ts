import { searchAny } from "@shared/searchNormalization";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { useApprovedInterfaceTextTranslator } from "@/hooks/useApprovedInterfaceTextTranslator";
import { useNavigationLabel } from "./navigationLabel";

/** Page-menu search: matches English and translated names, ignoring case, accents and punctuation. */
export function useNavigationSearch(query: string) {
  const { language } = useApplicationLanguage();
  const navigationLabel = useNavigationLabel();
  const translateInterfaceText = useApprovedInterfaceTextTranslator(language);
  const needle = query.trim();
  const matches = (text: string) => searchAny(needle, text, navigationLabel(text), translateInterfaceText(text));
  return { navigationLabel, needle, matches };
}
