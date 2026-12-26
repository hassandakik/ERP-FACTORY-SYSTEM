import { useEffect, useState } from "react";
import { ErrorState, LoadingState } from "@/components/ui/page-state";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { shellText, shellCatalog } from "@/i18n/catalog/shell";

interface AppLoadingStateProps {
  message?: string;
  showRecovery?: boolean;
}

const STARTUP_TIMEOUT_MS = 12_000;

function reloadWithFreshAssets() {
  const url = new URL(window.location.href);
  url.searchParams.set("_startup_recovery", Date.now().toString());
  window.location.replace(url.toString());
}

export function AppLoadingState({
  message = shellText("shell.loadingApplication"),
  showRecovery = false,
}: AppLoadingStateProps) {
  const { t } = useModuleTranslation(shellCatalog);
  const [timedOut, setTimedOut] = useState(false);

  useEffect(() => {
    if (showRecovery) return;
    const timer = window.setTimeout(() => setTimedOut(true), STARTUP_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [showRecovery]);

  if (showRecovery || timedOut) {
    return (
      <ErrorState
        className="h-full min-h-64 border-0 bg-transparent"
        title={showRecovery ? t("shell.applicationDataCould") : t("shell.applicationLoading")}
        description={t("shell.browserMayUsing")}
        actionLabel={t("shell.reloadApplication")}
        onAction={reloadWithFreshAssets}
        secondaryActionLabel={t("shell.goToSignIn")}
        onSecondaryAction={() => window.location.assign("/login")}
      />
    );
  }

  return (
    <LoadingState
      className="h-full min-h-64 border-0 bg-transparent"
      title={message}
      description={t("shell.preparingWorkspace")}
    />
  );
}
