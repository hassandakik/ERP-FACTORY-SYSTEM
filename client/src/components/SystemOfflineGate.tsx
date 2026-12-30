import { useEffect, useRef } from "react";
import { WifiOff } from "lucide-react";
import { useSystemAvailability } from "@/lib/api/systemAvailability";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsSessionsCatalog } from "@/i18n/catalog/settings-sessions";

/** A modal blocks all workspace input without unmounting active forms. */
export function SystemOfflineGate() {
  const { data } = useSystemAvailability();
  const blocked = data?.blocked === true;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const { t } = useModuleTranslation(settingsSessionsCatalog);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (blocked && !dialog.open) dialog.showModal();
    if (!blocked && dialog.open) dialog.close();
  }, [blocked]);

  return (
    <dialog
      ref={dialogRef}
      onCancel={(event) => event.preventDefault()}
      className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none bg-background text-foreground backdrop:bg-background"
      data-testid="system-offline-screen"
      aria-labelledby="system-offline-message"
    >
      <div className="flex min-h-dvh flex-col items-center justify-center gap-5 p-6 text-center">
        <WifiOff aria-hidden="true" className="h-14 w-14 text-muted-foreground" />
        <h1 id="system-offline-message" className="text-xl font-semibold sm:text-2xl">
          {t("settings-sessions.systemOfflineMessage")}
        </h1>
      </div>
    </dialog>
  );
}
