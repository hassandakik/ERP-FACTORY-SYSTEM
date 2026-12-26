import { useOptionalApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { applicationEnglishTranslations } from "@/i18n/applicationTranslations";
import { isStaleDocumentError } from "@/lib/voucherEditVersion";

/** Text for a failed save: the "someone else saved it" message for a stale document, else the error's own. */
export function useSaveErrorText() {
  const language = useOptionalApplicationLanguage();
  const staleEditText = language?.t("document.staleEdit") ?? applicationEnglishTranslations["document.staleEdit"];
  return <Fallback extends string | undefined>(error: { message?: string }, fallback: Fallback) =>
    isStaleDocumentError(error) ? staleEditText : error.message || fallback;
}
