import { shellCatalog } from "@/i18n/catalog/shell";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { useEffect, type ReactNode } from "react";
import { ToastErrorHelp } from "@/components/error-help/ToastErrorHelp";
import { clearAllToasts, useToast } from "@/hooks/use-toast";
import { COMPANY_WORKSPACE_TRANSITION_EVENT } from "@/lib/companyWorkspaceEvents";
import { Toast, ToastClose, ToastDescription, ToastProvider, ToastTitle, ToastViewport } from "@/components/ui/toast";

/** The words of a toast. A part that is not text (an icon, a list) is left out. */
const plainText = (...parts: ReactNode[]) => parts.filter((part) => typeof part === "string").join(" ");

export function Toaster() {
  const { toasts } = useToast();
  const { t } = useModuleTranslation(shellCatalog);

  useEffect(() => {
    window.addEventListener(COMPANY_WORKSPACE_TRANSITION_EVENT, clearAllToasts);
    return () => window.removeEventListener(COMPANY_WORKSPACE_TRANSITION_EVENT, clearAllToasts);
  }, []);

  return (
    <ToastProvider label={t("shell.notification")}>
      {toasts.map(function ({ id, title, description, action, shownAt, ...props }) {
        return (
          // An error stays until it is closed or replaced, so there is time to read it.
          <Toast key={id} duration={shownAt ? Infinity : undefined} {...props}>
            <div className="grid min-w-0 flex-1 gap-1">
              {title && <ToastTitle>{title}</ToastTitle>}
              {description && (
                <ToastDescription className="max-h-24 overflow-y-auto wrap-break-word">{description}</ToastDescription>
              )}
              {shownAt && <ToastErrorHelp text={plainText(title, description)} shownAt={shownAt} />}
            </div>
            {action}
            <ToastClose />
          </Toast>
        );
      })}
      <ToastViewport label={t("shell.notificationsHotkey")} />
    </ToastProvider>
  );
}
