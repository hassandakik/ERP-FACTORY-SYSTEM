import { Redirect } from "wouter";
import { preservePushNotificationIntent } from "@/lib/pushNotificationIntent";
import { AppLoadingState } from "./AppLoadingState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { shellCatalog } from "@/i18n/catalog/shell";

/** Keeps the loading cover up while the router moves to the workspace route. */
export function AppWorkspaceRedirect({ to }: { to: string }) {
  const { t } = useModuleTranslation(shellCatalog);
  return (
    <>
      <AppLoadingState message={t("shell.openingWorkspace")} />
      <Redirect replace to={preservePushNotificationIntent(to, window.location.search)} />
    </>
  );
}
