/**
 * The "i" on a red pop-up. The help opens inside the pop-up, not over it, so an
 * open dialog underneath stays open. When the pop-up does not say why the
 * server refused, the reason is added here.
 */
import { useState, useSyncExternalStore } from "react";
import { Info } from "lucide-react";
import { panelsCatalog } from "@/i18n/catalog/panels";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { findApiError, getRecentApiErrors, subscribeRecentApiErrors } from "@/lib/error-help/recentApiErrors";
import { ErrorHelpContent } from "./ErrorHelpContent";

export function ToastErrorHelp({ text, shownAt }: { text: string; shownAt: number }) {
  const { t } = useModuleTranslation(panelsCatalog);
  const [open, setOpen] = useState(false);
  const errors = useSyncExternalStore(subscribeRecentApiErrors, getRecentApiErrors, getRecentApiErrors);
  const error = findApiError(errors, text, shownAt);
  const reason = error?.message && !text.includes(error.message) ? error.message : null;

  return (
    <div className="grid gap-2">
      {reason && !open && (
        <p className="text-sm wrap-break-word" data-testid="text-error-reason">
          {t("panels.errorReason", { reason })}
        </p>
      )}
      <button
        type="button"
        aria-expanded={open}
        className="inline-flex min-h-6 w-fit items-center gap-1 rounded-md text-sm font-medium underline underline-offset-2 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-current touch:min-h-11"
        onClick={() => setOpen((value) => !value)}
        data-testid="button-toast-error-help"
      >
        <Info className="h-4 w-4" aria-hidden="true" />
        {t("panels.errorHelp")}
      </button>
      {open && (
        <div className="max-h-[55vh] overflow-y-auto border-t border-current/30 pt-2">
          <ErrorHelpContent text={text} error={error} shownAt={shownAt} />
        </div>
      )}
    </div>
  );
}
