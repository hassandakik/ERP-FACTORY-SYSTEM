/**
 * The "i" for an error written inside a page (see ErrorText). It reads the text
 * of the element it is in when opened.
 */
import { lazy, Suspense, useRef, useState } from "react";
import { Info } from "lucide-react";
import { shellCatalog } from "@/i18n/catalog/shell";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { findApiError, getRecentApiErrors } from "@/lib/error-help/recentApiErrors";
import type { OpenedHelp } from "./ErrorHelpPopover";

const ErrorHelpPopover = lazy(() => import("./ErrorHelpPopover"));

function readHelp(button: HTMLButtonElement): OpenedHelp {
  const text = button.parentElement?.textContent?.trim() ?? "";
  const errors = getRecentApiErrors();
  // The page error can be older than the click: take the refusal with the same text, whenever it was.
  const same = errors.find((error) => error.message.length > 3 && text.includes(error.message));
  return { text, error: same ?? findApiError(errors, text, Date.now()), shownAt: Date.now() };
}

export function ErrorHelpButton() {
  const { t } = useModuleTranslation(shellCatalog);
  const ref = useRef<HTMLButtonElement>(null);
  const [help, setHelp] = useState<OpenedHelp | null>(null);

  return (
    <>
      <button
        ref={ref}
        type="button"
        aria-label={t("shell.errorHelp")}
        aria-haspopup="dialog"
        aria-expanded={help !== null}
        onClick={(event) => setHelp(help ? null : readHelp(event.currentTarget))}
        className="ms-1 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full align-middle hover:bg-destructive/10 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring touch:h-11 touch:w-11"
        data-testid="button-error-help"
      >
        <Info className="h-4 w-4" aria-hidden="true" />
      </button>
      {help && (
        <Suspense fallback={null}>
          <ErrorHelpPopover help={help} button={ref} onClose={() => setHelp(null)} />
        </Suspense>
      )}
    </>
  );
}
