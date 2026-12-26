/**
 * The "i" for an error written inside a page. Put it in the error's element; it
 * reads the text around it when opened:
 *
 *   <p role="alert">{error.message} <ErrorHelpButton /></p>
 */
import { useRef, useState } from "react";
import { Info } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { panelsCatalog } from "@/i18n/catalog/panels";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { findApiError, getRecentApiErrors, type RecentApiError } from "@/lib/error-help/recentApiErrors";
import { ErrorHelpContent } from "./ErrorHelpContent";

interface OpenedHelp {
  text: string;
  error: RecentApiError | undefined;
  shownAt: number;
}

export function ErrorHelpButton() {
  const { t } = useModuleTranslation(panelsCatalog);
  const ref = useRef<HTMLButtonElement>(null);
  const [help, setHelp] = useState<OpenedHelp | null>(null);

  const onOpenChange = (open: boolean) => {
    if (!open) return setHelp(null);
    const text = ref.current?.parentElement?.textContent?.trim() ?? "";
    const errors = getRecentApiErrors();
    // The page error can be older than the click: take the refusal with the same text, whenever it was.
    const same = errors.find((error) => error.message.length > 3 && text.includes(error.message));
    setHelp({ text, error: same ?? findApiError(errors, text, Date.now()), shownAt: Date.now() });
  };

  return (
    <Popover open={help !== null} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <button
          ref={ref}
          type="button"
          aria-label={t("panels.errorHelp")}
          className="ms-1 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full align-middle hover:bg-destructive/10 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring touch:h-11 touch:w-11"
          data-testid="button-error-help"
        >
          <Info className="h-4 w-4" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="max-h-[70vh] w-80 max-w-[calc(100vw-2rem)] overflow-y-auto" align="start">
        {help && <ErrorHelpContent {...help} />}
      </PopoverContent>
    </Popover>
  );
}
